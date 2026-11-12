import {
  renderTemplateText,
  resolveVariable,
  templateVariables,
  utcToZoned,
  zonedToUtc,
} from '@chatwave/contracts';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, count, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { classifyMetaError } from '../../kernel/meta-graph/meta-errors';
import { MetaGraphFactory } from '../../kernel/meta-graph/meta-graph.module';
import { campaigns, campaignSteps, enrollments } from '../campaigns/schema';
import { ConnectionsService } from '../connections/connections.service';
import { ContactsService, type Contact } from '../contacts/contacts.service';
import { conversations } from '../inbox/schema';
import { MediaService } from '../media/media.service';
import { workspaces } from '../identity/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { RatesService } from '../rates/rates.service';
import { templates } from '../templates/schema';
import { buildTemplateMessage, MissingVariableError } from '../templates/template-meta.mapper';
import { messages } from './schema';
import type { Message } from './sending.service';

/** A contact over the daily cap is tried again on later days, this many times at most. */
const MAX_CAP_DEFERRALS = 3;

/** Retained for Meta error classification; the queue-free MVP does not retry automatically. */
export class RetryableSendError extends Error {}

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly contactsService: ContactsService,
    private readonly media: MediaService,
    private readonly meta: MetaGraphFactory,
    private readonly rates: RatesService,
    private readonly notifications: NotificationsService,
  ) {}

  private finish(id: string, set: Partial<Message>) {
    return this.db.update(messages).set(set).where(eq(messages.id, id));
  }
  private skip = (id: string, reason: string) => this.finish(id, { status: 'skipped', errorMessage: reason });
  private fail = (id: string, code: number, reason: string) => this.finish(id, { status: 'failed', errorCode: code || null, errorMessage: reason });

  /**
   * Sends one message. The message is claimed first, so a job that runs twice
   * cannot send twice (SND-01); every send-time check from SND-03 runs before
   * Meta is called.
   */
  async deliver(messageId: string, finalAttempt = true) {
    const [message] = await this.db
      .update(messages)
      .set({ status: 'sending' })
      .where(and(eq(messages.id, messageId), eq(messages.status, 'queued')))
      .returning();
    if (!message) return;

    const contact = await this.contactsService.findById(message.contactId);
    const connection = await this.connections.findById(message.connectionId);
    if (!contact || !connection) return this.skip(message.id, 'Contact or number no longer exists');

    // Kill switch or admin suspension: keep the message queued until sending is allowed again.
    const [workspace] = await this.db
      .select({ paused: workspaces.sendingPaused, status: workspaces.status })
      .from(workspaces)
      .where(eq(workspaces.id, message.workspaceId))
      .limit(1);
    if (!workspace || workspace.paused || workspace.status !== 'active') return this.finish(message.id, { status: 'queued' });

    // Campaign state: paused campaigns keep their messages queued for resume.
    let variableMap = null as (typeof campaignSteps.$inferSelect)['variableMap'] | null;
    let timezone = 'Asia/Kolkata';
    let dailyCap = 1;
    let windowStart = '08:00';
    if (message.campaignId) {
      const [campaign] = await this.db.select().from(campaigns).where(eq(campaigns.id, message.campaignId)).limit(1);
      if (!campaign || campaign.status === 'cancelled') return this.skip(message.id, 'Campaign cancelled');
      if (campaign.status === 'paused') return this.finish(message.id, { status: 'queued' });
      timezone = campaign.settings.timezone;
      dailyCap = campaign.settings.rules.perContactDailyCap;
      windowStart = campaign.settings.sendWindow.start;

      const [enrollment] = await this.db
        .select({ status: enrollments.status, reason: enrollments.stoppedReason })
        .from(enrollments)
        .where(and(eq(enrollments.campaignId, campaign.id), eq(enrollments.contactId, contact.id)))
        .limit(1);
      if (enrollment?.status === 'stopped') return this.skip(message.id, `Sequence stopped: ${enrollment.reason ?? 'stopped'}`);

      if (message.campaignStepId) {
        const [step] = await this.db.select().from(campaignSteps).where(eq(campaignSteps.id, message.campaignStepId)).limit(1);
        if (!step || step.status === 'cancelled' || step.status === 'stopped') return this.skip(message.id, 'Step stopped');
        variableMap = step.variableMap;
      }
    }

    if (connection.status !== 'active') return this.skip(message.id, 'WhatsApp number is not active');
    if (contact.status !== 'active') return this.skip(message.id, 'Contact opted out or is not reachable');

    try {
      const client = this.meta.for(this.connections.credentials(connection));
      const mediaId = message.mediaAssetId
        ? await this.media.metaMediaId(await this.media.find(message.workspaceId, message.mediaAssetId), connection.id, client)
        : null;
      const to = contact.phoneE164.replace(/^\+/, '');
      let payload: Record<string, unknown>;
      let text = message.text;
      let variables: Record<string, string> | undefined;

      if (message.type === 'template') {
        const [template] = await this.db.select().from(templates).where(eq(templates.id, message.templateId ?? '')).limit(1);
        if (!template || template.status !== 'approved') {
          await this.stopStep(message, `Template ${template?.name ?? ''} is ${template?.status ?? 'missing'}`);
          return this.skip(message.id, 'Template is not approved');
        }
        const marketing = template.category === 'MARKETING';
        if (marketing && contact.marketingOptOut) return this.skip(message.id, 'Contact stopped marketing messages');
        if (marketing && message.campaignId && (await this.capReached(message, timezone, dailyCap)))
          return this.deferToNextDay(message, timezone, windowStart);

        variables = variableMap
          ? Object.fromEntries(templateVariables(template.content).map((v) => [v, resolveVariable(variableMap![v], this.fields(contact))]))
          : ((message.payload?.variables as Record<string, string> | undefined) ?? {});
        payload = { to, ...buildTemplateMessage(template, variables, mediaId) };
        text = renderTemplateText(template.content.body, variables);
      } else {
        // Free-form messages are only allowed inside the 24-hour service window (SND-07).
        if (!(await this.windowOpen(connection.id, contact.id)))
          return this.fail(message.id, 131047, 'The 24-hour reply window has closed. Send a template instead.');
        payload =
          message.type === 'image'
            ? { to, type: 'image', image: { id: mediaId, ...(message.text ? { caption: message.text } : {}) } }
            : { to, type: 'text', text: { body: message.text ?? '', preview_url: false } };
      }

      const { wamid } = await client.sendMessage(payload);
      await this.finish(message.id, {
        // A fast status webhook may already have moved the message on.
        status: sql`case when ${messages.status} = 'sending' then 'sent' else ${messages.status} end` as unknown as Message['status'],
        wamid,
        text,
        sentAt: new Date(),
        payload: variables ? { variables } : message.payload,
        costPaiseEst: message.category ? await this.rates.estimate(message.category, 1) : null,
      });
      await this.db
        .update(conversations)
        .set({ lastMessageAt: new Date(), lastMessagePreview: (text ?? 'Image').slice(0, 140), lastMessageDirection: 'out' })
        .where(and(eq(conversations.connectionId, connection.id), eq(conversations.contactId, contact.id)));
    } catch (error) {
      if (error instanceof MissingVariableError) return this.skip(message.id, `${error.message} for this contact`);
      await this.handleSendError(message, contact, error, finalAttempt);
    }
  }

  private fields(contact: Contact) {
    return { name: contact.name, phone: contact.phoneE164, attributes: contact.attributes };
  }

  private async windowOpen(connectionId: string, contactId: string) {
    const [conversation] = await this.db
      .select({ expires: conversations.windowExpiresAt })
      .from(conversations)
      .where(and(eq(conversations.connectionId, connectionId), eq(conversations.contactId, contactId)))
      .limit(1);
    return !!conversation?.expires && conversation.expires > new Date();
  }

  /** Per-contact cap on marketing messages per day, across all campaigns on the number (CMP-17). */
  private async capReached(message: Message, timezone: string, cap: number) {
    const dayStart = zonedToUtc(utcToZoned(new Date(), timezone).date, '00:00', timezone);
    const [sent] = await this.db
      .select({ n: count() })
      .from(messages)
      .where(
        and(
          eq(messages.connectionId, message.connectionId),
          eq(messages.contactId, message.contactId),
          eq(messages.direction, 'out'),
          eq(messages.category, 'MARKETING'),
          inArray(messages.status, ['sent', 'delivered', 'read']),
          gte(messages.sentAt, dayStart),
          ne(messages.id, message.id),
        ),
      );
    return (sent?.n ?? 0) >= cap;
  }

  /** Moves a capped send to the start of the next day's send window instead of dropping it (CMP-17). */
  private async deferToNextDay(message: Message, timezone: string, windowStart: string) {
    const deferrals = Number(message.payload?.deferrals ?? 0);
    if (deferrals >= MAX_CAP_DEFERRALS) return this.skip(message.id, 'Daily message cap reached for this contact');
    const tomorrow = utcToZoned(new Date(Date.now() + 86_400_000), timezone).date;
    const notBefore = zonedToUtc(tomorrow, windowStart, timezone);
    await this.finish(message.id, { status: 'queued', notBefore, payload: { ...message.payload, deferrals: deferrals + 1 } });
    this.logger.warn(`Message ${message.id} deferred until ${notBefore.toISOString()}; queue-free MVP requires manual campaign processing for delayed sends.`);
  }

  /** A broken template stops the whole step instead of failing one message at a time. */
  private async stopStep(message: Message, reason: string) {
    if (!message.campaignStepId) return;
    const [stopped] = await this.db
      .update(campaignSteps)
      .set({ status: 'stopped', stoppedReason: reason })
      .where(and(eq(campaignSteps.id, message.campaignStepId), ne(campaignSteps.status, 'stopped')))
      .returning({ id: campaignSteps.id });
    // Several in-flight messages can hit the same broken template; only the first stops the step.
    if (!stopped) return;
    await this.db
      .update(messages)
      .set({ status: 'skipped', errorMessage: reason })
      .where(and(eq(messages.campaignStepId, message.campaignStepId), eq(messages.status, 'queued')));
    this.logger.warn(`Stopped campaign step ${message.campaignStepId}: ${reason}`);
    await this.notifications.notifyRole(message.workspaceId, 'campaigns.manage', {
      kind: 'campaign',
      title: 'A campaign send was stopped',
      body: reason,
      href: message.campaignId ? `/campaigns/${message.campaignId}` : null,
    });
  }

  /** Decides what to do with a failed send (PRD Appendix A, SND-04). */
  private async handleSendError(message: Message, contact: Contact, error: unknown, finalAttempt: boolean) {
    const { action, code, message: reason } = classifyMetaError(error);
    switch (action) {
      case 'retry':
      case 'retry_once':
        if (finalAttempt) return this.fail(message.id, code, reason);
        await this.finish(message.id, { status: 'queued' });
        throw new RetryableSendError(reason);
      case 'suppress':
        await this.contactsService.suppress(contact, 'invalid', 'Meta: not on WhatsApp');
        return this.fail(message.id, code, 'This number is not on WhatsApp');
      case 'opt_out':
        await this.contactsService.setMarketingOptOut(contact.id, true);
        return this.fail(message.id, code, 'Contact stopped marketing messages');
      case 'stop_step':
        await this.stopStep(message, reason);
        return this.fail(message.id, code, reason);
      case 'pause_connection':
        await this.connections.setStatus(message.connectionId, 'paused');
        this.logger.error(`Paused connection ${message.connectionId}: ${reason}`);
        await this.notifications.notifyRole(message.workspaceId, 'connections.manage', {
          kind: 'connection',
          title: 'A WhatsApp number stopped sending',
          body: `Meta refused a message: ${reason}. Check the token and the payment method, then test the connection.`,
          href: '/settings/whatsapp',
        });
        return this.fail(message.id, code, reason);
      default:
        return this.fail(message.id, code, reason);
    }
  }
}
