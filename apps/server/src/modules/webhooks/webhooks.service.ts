import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { ConnectionsService, type Connection } from '../connections/connections.service';
import { InboxService, type MetaInboundMessage } from '../inbox/inbox.service';
import { SendingService, type MetaStatus } from '../sending/sending.service';
import { TemplatesService } from '../templates/templates.service';
import { workspaces } from '../identity/schema';
import { waConnections } from '../connections/schema';
import { webhookEvents } from './schema';

interface MetaChange {
  field: string;
  value: Record<string, unknown>;
}

const RETENTION_DAYS = 30;

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly inbox: InboxService,
    private readonly sending: SendingService,
    private readonly templatesService: TemplatesService,
  ) {}

  /** Stores and processes the verified webhook directly in the API for the MVP. */
  async ingest(connection: Connection, payload: Record<string, unknown>) {
    const [event] = await this.db
      .insert(webhookEvents)
      .values({ workspaceId: connection.workspaceId, connectionId: connection.id, signatureOk: true, payload })
      .returning({ id: webhookEvents.id });
    await this.process(event!.id, 1, true);
  }

  // --- Direct API processing ---------------------------------------------

  async process(eventId: string, attempt: number, finalAttempt: boolean) {
    const [event] = await this.db.select().from(webhookEvents).where(eq(webhookEvents.id, eventId)).limit(1);
    if (!event || event.status === 'processed') return;
    const connection = await this.connections.findById(event.connectionId);
    if (!connection) return;

    try {
      const entries = (event.payload.entry as Array<{ changes?: MetaChange[] }> | undefined) ?? [];
      for (const entry of entries) {
        for (const change of entry.changes ?? []) await this.applyChange(connection, change, attempt);
      }
      await this.db.update(webhookEvents).set({ status: 'processed', processedAt: new Date(), attempts: attempt }).where(eq(webhookEvents.id, eventId));
      await this.connections.touchWebhook(connection.id);
    } catch (error) {
      // After the last attempt the event stays here as a dead letter for replay (WHK-05).
      await this.db
        .update(webhookEvents)
        .set({ status: finalAttempt ? 'failed' : 'received', attempts: attempt, error: error instanceof Error ? error.message : String(error) })
        .where(eq(webhookEvents.id, eventId));
      throw error;
    }
  }

  private async applyChange(connection: Connection, change: MetaChange, attempt: number) {
    const { field, value } = change;
    switch (field) {
      case 'messages': {
        const profiles = (value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }> | undefined) ?? [];
        for (const inbound of (value.messages as MetaInboundMessage[] | undefined) ?? []) {
          const name = profiles.find((p) => p.wa_id === inbound.from)?.profile?.name ?? null;
          await this.inbox.handleInbound(connection, inbound, name);
        }
        for (const status of (value.statuses as MetaStatus[] | undefined) ?? []) {
          const known = await this.sending.applyStatus(status);
          // A status can overtake the send call that stores the message ID: retry briefly.
          if (!known && attempt < 3) throw new Error(`Status for unknown message ${status.id}`);
        }
        break;
      }
      case 'message_template_status_update':
        await this.templatesService.applyStatusUpdate(connection, value);
        break;
      case 'template_category_update':
        await this.templatesService.applyCategoryUpdate(connection, value);
        break;
      case 'phone_number_quality_update':
        if (value.current_limit || value.event) this.logger.log(`Quality update for ${connection.label}: ${JSON.stringify(value)}`);
        if (typeof value.quality_rating === 'string') await this.connections.setQuality(connection.id, value.quality_rating);
        break;
      default:
        this.logger.debug(`Ignored webhook field ${field}`);
    }
  }

  /** Events that failed every attempt, across all workspaces, for the platform admin (WHK-05). */
  deadLetters() {
    return this.db
      .select({
        id: webhookEvents.id,
        workspace: workspaces.name,
        connection: waConnections.label,
        attempts: webhookEvents.attempts,
        error: webhookEvents.error,
        receivedAt: webhookEvents.receivedAt,
        fields: sql<string[]>`array(select distinct c->>'field' from jsonb_array_elements(coalesce(${webhookEvents.payload}->'entry', '[]'::jsonb)) e, jsonb_array_elements(coalesce(e->'changes', '[]'::jsonb)) c)`,
      })
      .from(webhookEvents)
      .innerJoin(workspaces, eq(workspaces.id, webhookEvents.workspaceId))
      .innerJoin(waConnections, eq(waConnections.id, webhookEvents.connectionId))
      .where(eq(webhookEvents.status, 'failed'))
      .orderBy(desc(webhookEvents.receivedAt))
      .limit(200);
  }

  /** Puts a dead-lettered event back on the queue. Processing is idempotent, so a replay is safe. */
  async replay(eventId: string) {
    const [event] = await this.db
      .update(webhookEvents)
      .set({ status: 'received', attempts: 0, error: null })
      .where(and(eq(webhookEvents.id, eventId), eq(webhookEvents.status, 'failed')))
      .returning({ id: webhookEvents.id });
    if (event) await this.process(event.id, 1, true);
    return { replayed: !!event };
  }

  /** Deletes raw events past the retention period (WHK-06). */
  async purge() {
    await this.db.delete(webhookEvents).where(lt(webhookEvents.receivedAt, sql`now() - make_interval(days => ${RETENTION_DAYS})`));
  }
}
