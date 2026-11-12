import { SERVICE_WINDOW_MS, type SendReplyInput } from '@chatwave/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, ilike, isNotNull, or, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { MetaGraphFactory } from '../../kernel/meta-graph/meta-graph.module';
import { CampaignsService } from '../campaigns/campaigns.service';
import { campaigns } from '../campaigns/schema';
import { ConnectionsService, type Connection } from '../connections/connections.service';
import { waConnections } from '../connections/schema';
import { ContactsService } from '../contacts/contacts.service';
import { normalisePhone } from '../contacts/phone';
import { contacts } from '../contacts/schema';
import { memberships, user } from '../identity/schema';
import { NotificationsService } from '../notifications/notifications.service';
import type { RequestContext } from '../identity/request-context';
import { MediaService } from '../media/media.service';
import { messages } from '../sending/schema';
import { SendingService } from '../sending/sending.service';
import { templates } from '../templates/schema';
import { TemplatesService } from '../templates/templates.service';
import { conversations } from './schema';

export interface MetaInboundMessage {
  from: string;
  id: string;
  timestamp?: string;
  type: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { id?: string; title?: string } };
  image?: { caption?: string };
}

const OPT_OUT_RE = /^\s*(stop|unsubscribe|opt[\s-]?out|cancel)\s*[.!]?\s*$/i;
/** How far back an inbound message is credited to the campaign that last wrote to the contact. */
const ATTRIBUTION_MS = 7 * 86_400_000;

@Injectable()
export class InboxService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly contactsService: ContactsService,
    private readonly campaignsService: CampaignsService,
    private readonly sending: SendingService,
    private readonly templatesService: TemplatesService,
    private readonly media: MediaService,
    private readonly meta: MetaGraphFactory,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Stores an inbound message, opens the 24-hour window, and applies reply rules:
   * STOP opts the contact out everywhere; any other reply stops sequences that
   * ask for it. Safe to run twice for the same message (WHK-04).
   */
  async handleInbound(connection: Connection, inbound: MetaInboundMessage, profileName: string | null) {
    const phone = normalisePhone(`+${inbound.from.replace(/^\+/, '')}`);
    if (!phone) return;
    const receivedAt = inbound.timestamp ? new Date(Number(inbound.timestamp) * 1000) : new Date();
    const contact = await this.contactsService.findOrCreateByPhone(connection.workspaceId, phone, profileName, 'Messaged the business on WhatsApp');

    const buttonPayload = inbound.button?.payload ?? inbound.interactive?.button_reply?.id ?? null;
    const type = inbound.type === 'text' ? 'text' : buttonPayload || inbound.type === 'button' ? 'button' : inbound.type === 'image' ? 'image' : 'other';
    const text =
      inbound.text?.body ??
      inbound.button?.text ??
      inbound.interactive?.button_reply?.title ??
      inbound.image?.caption ??
      (type === 'image' ? 'Sent an image' : `Sent a ${inbound.type} message`);

    const [lastCampaignMessage] = await this.db
      .select({ campaignId: messages.campaignId })
      .from(messages)
      .where(
        and(
          eq(messages.contactId, contact.id),
          eq(messages.connectionId, connection.id),
          eq(messages.direction, 'out'),
          isNotNull(messages.campaignId),
          sql`${messages.createdAt} > ${new Date(receivedAt.getTime() - ATTRIBUTION_MS)}`,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const campaignId = lastCampaignMessage?.campaignId ?? null;

    const [stored] = await this.db
      .insert(messages)
      .values({
        workspaceId: connection.workspaceId,
        connectionId: connection.id,
        contactId: contact.id,
        campaignId,
        direction: 'in',
        type,
        text,
        payload: buttonPayload ? { buttonPayload } : null,
        wamid: inbound.id,
        status: 'received',
        createdAt: receivedAt,
      })
      .onConflictDoNothing({ target: messages.wamid })
      .returning({ id: messages.id });
    if (!stored) return; // already processed

    const windowExpiresAt = new Date(receivedAt.getTime() + SERVICE_WINDOW_MS);
    const preview = text.slice(0, 140);
    const [conversation] = await this.db
      .insert(conversations)
      .values({
        workspaceId: connection.workspaceId,
        connectionId: connection.id,
        contactId: contact.id,
        unreadCount: 1,
        windowExpiresAt,
        lastMessageAt: receivedAt,
        lastMessagePreview: preview,
        lastMessageDirection: 'in',
        sourceCampaignId: campaignId,
      })
      .onConflictDoUpdate({
        target: [conversations.connectionId, conversations.contactId],
        set: {
          state: 'open',
          unreadCount: sql`${conversations.unreadCount} + 1`,
          windowExpiresAt,
          lastMessageAt: receivedAt,
          lastMessagePreview: preview,
          lastMessageDirection: 'in',
          sourceCampaignId: sql`coalesce(${campaignId}::uuid, ${conversations.sourceCampaignId})`,
        },
      })
      .returning({ id: conversations.id });
    await this.contactsService.touchInbound(contact.id, receivedAt);

    if (OPT_OUT_RE.test(text)) {
      await this.contactsService.suppress(contact, 'opt_out', 'Replied STOP');
      await this.campaignsService.stopAll(contact.id, 'opted out');
    } else {
      await this.campaignsService.stopOnReply(contact.id);
    }

    await this.notifications.evaluateInbound({
      workspaceId: connection.workspaceId,
      contactId: contact.id,
      contactName: contact.name ?? contact.phoneE164,
      conversationId: conversation!.id,
      event: { text, isButton: type === 'button', campaignId },
    });
  }

  async list(workspaceId: string, query: { state?: string; search?: string; assigneeId?: string }) {
    const term = query.search ? `%${query.search}%` : null;
    return this.db
      .select({
        id: conversations.id,
        state: conversations.state,
        unreadCount: conversations.unreadCount,
        windowExpiresAt: conversations.windowExpiresAt,
        lastMessageAt: conversations.lastMessageAt,
        lastMessagePreview: conversations.lastMessagePreview,
        lastMessageDirection: conversations.lastMessageDirection,
        connectionId: conversations.connectionId,
        connectionLabel: waConnections.label,
        contactId: contacts.id,
        contactName: contacts.name,
        contactPhone: contacts.phoneE164,
        contactStatus: contacts.status,
        sourceCampaign: campaigns.name,
        assigneeId: conversations.assigneeId,
        assigneeName: user.name,
      })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .innerJoin(waConnections, eq(waConnections.id, conversations.connectionId))
      .leftJoin(campaigns, eq(campaigns.id, conversations.sourceCampaignId))
      .leftJoin(user, eq(user.id, conversations.assigneeId))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          query.state === 'open' || query.state === 'resolved' ? eq(conversations.state, query.state) : undefined,
          term ? or(ilike(contacts.name, term), ilike(contacts.phoneE164, term)) : undefined,
          query.assigneeId ? eq(conversations.assigneeId, query.assigneeId) : undefined,
        ),
      )
      .orderBy(desc(conversations.lastMessageAt))
      .limit(100);
  }

  private async find(workspaceId: string, id: string) {
    const [conversation] = await this.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId)))
      .limit(1);
    if (!conversation) throw new NotFoundException('Conversation not found');
    return conversation;
  }

  /** The conversation timeline, oldest first. Opening it clears the unread count. */
  async thread(workspaceId: string, id: string) {
    const conversation = await this.find(workspaceId, id);
    const rows = await this.db
      .select({
        id: messages.id,
        direction: messages.direction,
        type: messages.type,
        text: messages.text,
        status: messages.status,
        errorMessage: messages.errorMessage,
        mediaAssetId: messages.mediaAssetId,
        templateName: templates.name,
        campaignName: campaigns.name,
        sentByName: user.name,
        createdAt: messages.createdAt,
        sentAt: messages.sentAt,
        deliveredAt: messages.deliveredAt,
        readAt: messages.readAt,
      })
      .from(messages)
      .leftJoin(templates, eq(templates.id, messages.templateId))
      .leftJoin(campaigns, eq(campaigns.id, messages.campaignId))
      .leftJoin(user, eq(user.id, messages.sentBy))
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.connectionId, conversation.connectionId), eq(messages.contactId, conversation.contactId)))
      .orderBy(desc(messages.createdAt))
      .limit(200);
    const media = await this.media.viewsById(workspaceId, rows.map((r) => r.mediaAssetId));
    if (conversation.unreadCount > 0) await this.db.update(conversations).set({ unreadCount: 0 }).where(eq(conversations.id, id));
    return {
      conversation: { ...conversation, unreadCount: 0 },
      contact: await this.contactsService.get(workspaceId, conversation.contactId),
      messages: rows.reverse().map(({ mediaAssetId, ...m }) => ({ ...m, media: media.get(mediaAssetId ?? '') ?? null })),
    };
  }

  /** Replies with text or an image inside the 24-hour window, or with a template outside it (INB-03). */
  async reply(ctx: RequestContext, id: string, input: SendReplyInput) {
    const conversation = await this.find(ctx.workspaceId, id);
    const base = { workspaceId: ctx.workspaceId, connectionId: conversation.connectionId, contactId: conversation.contactId, sentBy: ctx.user.id };

    if (input.type === 'template') {
      const template = await this.templatesService.find(ctx.workspaceId, input.templateId);
      if (template.status !== 'approved') throw new ConflictException('Only approved templates can be sent.');
      if (template.connectionId !== conversation.connectionId) throw new ConflictException('That template belongs to a different WhatsApp number.');
      const headerAsset = template.content.header.type === 'IMAGE' ? (input.mediaAssetId ?? template.content.header.mediaAssetId) : null;
      if (template.content.header.type === 'IMAGE' && !headerAsset) throw new BadRequestException('Pick an image for this template.');
      return this.sending.queueDirect({ ...base, type: 'template', templateId: template.id, mediaAssetId: headerAsset, variables: input.variables, category: template.category });
    }

    if (!conversation.windowExpiresAt || conversation.windowExpiresAt <= new Date())
      throw new ConflictException('The 24-hour reply window has closed. Send an approved template to restart the conversation.');
    if (input.type === 'image') {
      await this.media.find(ctx.workspaceId, input.mediaAssetId);
      return this.sending.queueDirect({ ...base, type: 'image', mediaAssetId: input.mediaAssetId, text: input.caption || null });
    }
    return this.sending.queueDirect({ ...base, type: 'text', text: input.text });
  }

  /** Adds an internal note to the timeline. Notes are never sent to the contact (INB-04). */
  async addNote(ctx: RequestContext, id: string, text: string) {
    const conversation = await this.find(ctx.workspaceId, id);
    await this.db.insert(messages).values({
      workspaceId: ctx.workspaceId,
      connectionId: conversation.connectionId,
      contactId: conversation.contactId,
      direction: 'out',
      type: 'note',
      status: 'note',
      text,
      sentBy: ctx.user.id,
    });
  }

  async update(workspaceId: string, id: string, input: { state?: 'open' | 'resolved'; assigneeId?: string | null }) {
    await this.find(workspaceId, id);
    if (input.assigneeId) {
      const [member] = await this.db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, input.assigneeId)))
        .limit(1);
      if (!member) throw new BadRequestException('Conversations can only be assigned to members of this workspace');
    }
    const [updated] = await this.db.update(conversations).set(input).where(eq(conversations.id, id)).returning();
    return updated!;
  }

  /** Mock mode only: pretends a contact sent a message, so the inbox can be tried without Meta. */
  async simulateInbound(workspaceId: string, input: { connectionId: string; phone: string; text: string; name?: string }) {
    const connection = await this.connections.find(workspaceId, input.connectionId);
    const mock = this.meta.mock(this.connections.credentials(connection));
    if (!mock) throw new NotFoundException('Simulated replies are only available in mock mode');
    const phone = normalisePhone(input.phone);
    if (!phone) throw new BadRequestException('That phone number is not valid.');
    mock.simulateInbound(phone, input.text, input.name);
    return { queued: true };
  }
}
