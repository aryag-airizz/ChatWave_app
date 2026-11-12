import { type QuickSendInput } from '@chatwave/contracts';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { ConnectionsService } from '../connections/connections.service';
import { ContactsService } from '../contacts/contacts.service';
import { normalisePhone } from '../contacts/phone';
import { TemplatesService } from '../templates/templates.service';
import { DeliveryService } from './delivery.service';
import { messages } from './schema';

export type Message = typeof messages.$inferSelect;
export interface DirectMessage {
  workspaceId: string;
  connectionId: string;
  contactId: string;
  type: 'template' | 'text' | 'image';
  templateId?: string | null;
  mediaAssetId?: string | null;
  text?: string | null;
  variables?: Record<string, string>;
  category?: string | null;
  sentBy?: string | null;
}

export interface MetaStatus {
  id: string;
  status: string;
  timestamp?: string;
  errors?: Array<{ code?: number; title?: string; message?: string }>;
}

@Injectable()
export class SendingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly contactsService: ContactsService,
    private readonly templatesService: TemplatesService,
    private readonly delivery: DeliveryService,
  ) {}

  /** Persist and send immediately through Meta for the MVP (no queue/worker). */
  async queueDirect(input: DirectMessage): Promise<Message> {
    const [message] = await this.db
      .insert(messages)
      .values({
        workspaceId: input.workspaceId,
        connectionId: input.connectionId,
        contactId: input.contactId,
        direction: 'out',
        type: input.type,
        templateId: input.templateId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        text: input.text ?? null,
        payload: input.variables ? { variables: input.variables } : null,
        category: input.category ?? null,
        status: 'queued',
        sentBy: input.sentBy ?? null,
      })
      .returning();
    await this.delivery.deliver(message!.id, true);
    const [updated] = await this.db.select().from(messages).where(eq(messages.id, message!.id)).limit(1);
    return updated ?? message!;
  }

  /** Executes due message IDs directly. Future-dated sends remain queued in PostgreSQL for manual refresh/processing in this MVP. */
  async enqueue(messageIds: string[], delayMs = 0) {
    if (delayMs > 0) return;
    for (const messageId of messageIds) await this.delivery.deliver(messageId, true);
  }

  /** Sends an approved template to a short pasted list without creating a campaign (SND-09). */
  async quickSend(workspaceId: string, userId: string, input: QuickSendInput) {
    const template = await this.templatesService.find(workspaceId, input.templateId);
    if (template.status !== 'approved') throw new ConflictException('Only approved templates can be sent.');
    const connection = await this.connections.find(workspaceId, template.connectionId);
    if (connection.status !== 'active') throw new ConflictException('This WhatsApp number is not active.');
    const headerAsset = template.content.header.type === 'IMAGE' ? (input.mediaAssetId ?? template.content.header.mediaAssetId) : null;
    if (template.content.header.type === 'IMAGE' && !headerAsset) throw new ConflictException('Pick an image for this template.');

    const rejected: Array<{ phone: string; reason: string }> = [];
    const seen = new Set<string>();
    let queued = 0;
    for (const raw of input.phones) {
      const phone = normalisePhone(raw);
      if (!phone) rejected.push({ phone: raw, reason: 'Not a valid phone number' });
      else if (seen.has(phone)) rejected.push({ phone: raw, reason: 'Repeated in the list' });
      else if (await this.contactsService.isSuppressed(workspaceId, phone)) rejected.push({ phone: raw, reason: 'Opted out or blocked' });
      else {
        seen.add(phone);
        const contact = await this.contactsService.findOrCreateByPhone(workspaceId, phone, null, 'Quick send');
        if (contact.status !== 'active') {
          rejected.push({ phone: raw, reason: 'Opted out or blocked' });
          continue;
        }
        await this.queueDirect({
          workspaceId,
          connectionId: connection.id,
          contactId: contact.id,
          type: 'template',
          templateId: template.id,
          mediaAssetId: headerAsset,
          variables: input.variables,
          category: template.category,
          sentBy: userId,
        });
        queued++;
      }
    }
    return { queued, rejected };
  }

  /**
   * Applies a delivery status from Meta. Statuses only move forward, even when
   * webhooks arrive out of order (SND-05). Returns false for an unknown message.
   */
  async applyStatus(status: MetaStatus): Promise<boolean> {
    const at = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();
    const current = messages.status;
    const set =
      status.status === 'sent'
        ? { sentAt: sql`coalesce(${messages.sentAt}, ${at})`, status: sql`case when ${current} in ('queued','sending') then 'sent' else ${current} end` }
        : status.status === 'delivered'
          ? {
              deliveredAt: sql`coalesce(${messages.deliveredAt}, ${at})`,
              status: sql`case when ${current} in ('queued','sending','sent') then 'delivered' else ${current} end`,
            }
          : status.status === 'read'
            ? {
                readAt: sql`coalesce(${messages.readAt}, ${at})`,
                deliveredAt: sql`coalesce(${messages.deliveredAt}, ${at})`,
                status: sql`case when ${current} <> 'failed' then 'read' else ${current} end`,
              }
            : status.status === 'failed'
              ? {
                  status: sql`case when ${current} in ('delivered','read') then ${current} else 'failed' end`,
                  errorCode: status.errors?.[0]?.code ?? null,
                  errorMessage: status.errors?.[0]?.title ?? status.errors?.[0]?.message ?? 'Delivery failed',
                }
              : null;
    if (!set) return true;

    const [message] = await this.db
      .update(messages)
      .set(set as Record<string, unknown>)
      .where(eq(messages.wamid, status.id))
      .returning({ contactId: messages.contactId });
    if (!message) return false;

    // Delivery failures that say something lasting about the contact (Appendix A).
    const code = status.status === 'failed' ? status.errors?.[0]?.code : undefined;
    if (code === 131026) {
      const contact = await this.contactsService.findById(message.contactId);
      if (contact) await this.contactsService.suppress(contact, 'invalid', 'Meta: not on WhatsApp');
    } else if (code === 131050) {
      await this.contactsService.setMarketingOptOut(message.contactId, true);
    }
    return true;
  }
}
