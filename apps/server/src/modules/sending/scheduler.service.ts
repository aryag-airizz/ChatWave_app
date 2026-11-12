import { planSendDays } from '@chatwave/contracts';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { campaigns, campaignSteps } from '../campaigns/schema';
import { waConnections } from '../connections/schema';
import { workspaces } from '../identity/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { templates } from '../templates/schema';
import { messages } from './schema';
import { SendingService } from './sending.service';

/** A claimed message that never finished is marked failed rather than sent twice. */
const STUCK_AFTER = sql`interval '10 minutes'`;
const DAY_MS = 86_400_000;

@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private interval?: ReturnType<typeof setInterval>;
  private ticking = false;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly sending: SendingService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    // The API process owns this lightweight scheduler in the queue-free MVP.
    // No separate worker or Redis service is required.
    this.interval = setInterval(() => void this.tick().catch((error) => this.logger.error(error)), 10_000);
    void this.tick().catch((error) => this.logger.error(error));
  }

  onModuleDestroy() {
    if (this.interval) clearInterval(this.interval);
  }

  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.startDueSteps();
      await this.processDueMessages();
      await this.finishSteps();
    } finally {
      this.ticking = false;
    }
  }

  /** Dispatches ready PostgreSQL rows directly through the API (no Redis queue). */
  private async processDueMessages() {
    const due = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.status, 'queued'), or(isNull(messages.notBefore), lte(messages.notBefore, new Date()))))
      .orderBy(messages.createdAt)
      .limit(100);
    if (due.length) await this.sending.enqueue(due.map((row) => row.id));
  }

  /** Turns each due step into one queued message per enrolled contact. */
  private async startDueSteps() {
    const due = await this.db
      .select({ step: campaignSteps, connectionId: campaigns.connectionId, category: templates.category, dailyLimit: waConnections.messagingLimit })
      .from(campaignSteps)
      .innerJoin(campaigns, eq(campaigns.id, campaignSteps.campaignId))
      .innerJoin(templates, eq(templates.id, campaignSteps.templateId))
      .innerJoin(waConnections, eq(waConnections.id, campaigns.connectionId))
      .innerJoin(workspaces, eq(workspaces.id, campaigns.workspaceId))
      .where(
        and(
          eq(campaignSteps.status, 'scheduled'),
          lte(campaignSteps.scheduledAt, new Date()),
          eq(campaigns.status, 'running'),
          // The kill switch and admin suspension hold steps back until lifted.
          eq(workspaces.sendingPaused, false),
          eq(workspaces.status, 'active'),
        ),
      )
      .orderBy(campaignSteps.scheduledAt)
      .limit(20);

    for (const { step, connectionId, category, dailyLimit } of due) {
      const started = Date.now();
      const batches = await this.db.transaction(async (tx) => {
        const [claimed] = await tx
          .update(campaignSteps)
          .set({ status: 'sending', startedAt: new Date() })
          .where(and(eq(campaignSteps.id, step.id), eq(campaignSteps.status, 'scheduled')))
          .returning({ id: campaignSteps.id });
        if (!claimed) return [];

        // The unique (campaign_step_id, contact_id) constraint makes this safe to repeat (SND-01).
        await tx.execute(sql`
          insert into messages (workspace_id, connection_id, contact_id, campaign_id, campaign_step_id, direction, type, template_id, media_asset_id, category, status)
          select ${step.workspaceId}::uuid, ${connectionId}::uuid, e.contact_id, ${step.campaignId}::uuid, ${step.id}::uuid, 'out', 'template', ${step.templateId}::uuid, ${step.mediaAssetId}::uuid, ${category}, 'queued'
          from enrollments e
          join contacts c on c.id = e.contact_id
          where e.campaign_id = ${step.campaignId} and e.status = 'active' and c.status = 'active'
          on conflict (campaign_step_id, contact_id) do nothing`);

        // Engaged contacts go first when the send has to be spread over days.
        const queued = await tx.execute<{ id: string }>(sql`
          select m.id from messages m join contacts c on c.id = m.contact_id
          where m.campaign_step_id = ${step.id} and m.status = 'queued'
          order by c.last_inbound_at desc nulls last, m.id`);
        const ids = queued.rows.map((r) => r.id);
        await tx.update(campaignSteps).set({ recipients: ids.length }).where(eq(campaignSteps.id, step.id));

        // More recipients than the number's 24-hour messaging limit: one batch per day (CMP-08).
        const result: Array<{ ids: string[]; notBefore: Date | null }> = [];
        let offset = 0;
        for (const [day, size] of planSendDays(ids.length, dailyLimit).entries()) {
          const slice = ids.slice(offset, offset + size);
          offset += size;
          const notBefore = day === 0 ? null : new Date(started + day * DAY_MS);
          if (notBefore) await tx.execute(sql`update messages set not_before = ${notBefore} where id = any(${`{${slice.join(',')}}`}::uuid[])`);
          result.push({ ids: slice, notBefore });
        }
        return result;
      });

      for (const batch of batches) await this.sending.enqueue(batch.ids, batch.notBefore ? batch.notBefore.getTime() - Date.now() : 0);
      const total = batches.reduce((sum, b) => sum + b.ids.length, 0);
      if (total > 0) this.logger.log(`Step ${step.position + 1} of campaign ${step.campaignId}: queued ${total} messages over ${batches.length} day(s)`);
    }
  }

  /** Closes steps with nothing left to send, then campaigns with no steps left. */
  private async finishSteps() {
    await this.db
      .update(messages)
      .set({ status: 'failed', errorMessage: 'Sending was interrupted' })
      .where(and(eq(messages.status, 'sending'), sql`${messages.updatedAt} < now() - ${STUCK_AFTER}`));

    await this.db.execute(sql`
      update campaign_steps s set status = 'completed', completed_at = now()
      where s.status = 'sending'
        and exists (select 1 from campaigns c where c.id = s.campaign_id and c.status = 'running')
        and not exists (select 1 from messages m where m.campaign_step_id = s.id and m.status in ('queued', 'sending'))`);

    const finished = await this.db.execute<{ id: string; workspace_id: string; name: string }>(sql`
      update campaigns c set status = 'completed', completed_at = now()
      where c.status = 'running'
        and exists (select 1 from campaign_steps s where s.campaign_id = c.id)
        and not exists (select 1 from campaign_steps s where s.campaign_id = c.id and s.status in ('scheduled', 'sending'))
      returning c.id, c.workspace_id, c.name`);
    for (const campaign of finished.rows) {
      await this.notifications.notifyRole(campaign.workspace_id, 'campaigns.manage', {
        kind: 'campaign',
        title: `“${campaign.name}” finished`,
        body: 'Every send in this campaign is complete. See the results.',
        href: `/campaigns/${campaign.id}`,
      });
    }
  }

  /** Re-queues waiting messages, keeping any remaining delay on messages held for a later day. */
  private async requeue(rows: Array<{ id: string; notBefore: Date | null }>) {
    const now = Date.now();
    const ready = rows.filter((r) => !r.notBefore || r.notBefore.getTime() <= now).map((r) => r.id);
    await this.sending.enqueue(ready);
    for (const row of rows) {
      if (row.notBefore && row.notBefore.getTime() > now) await this.sending.enqueue([row.id], row.notBefore.getTime() - now);
    }
  }

  /** Puts a resumed campaign's waiting messages back on the queue. */
  async resume(campaignId: string) {
    const rows = await this.db
      .select({ id: messages.id, notBefore: messages.notBefore })
      .from(messages)
      .innerJoin(campaignSteps, eq(campaignSteps.id, messages.campaignStepId))
      .where(and(eq(messages.campaignId, campaignId), eq(messages.status, 'queued'), eq(campaignSteps.status, 'sending')));
    await this.requeue(rows);
    await this.tick();
  }

  /** After the kill switch or a suspension is lifted: re-queues everything that was held back. */
  async resumeWorkspace(workspaceId: string) {
    const rows = await this.db.execute<{ id: string; not_before: Date | null }>(sql`
      select m.id, m.not_before from messages m
      left join campaigns c on c.id = m.campaign_id
      left join campaign_steps s on s.id = m.campaign_step_id
      where m.workspace_id = ${workspaceId} and m.status = 'queued'
        and (m.campaign_id is null or (c.status = 'running' and s.status = 'sending'))`);
    await this.requeue(rows.rows.map((r) => ({ id: r.id, notBefore: r.not_before ? new Date(r.not_before) : null })));
    await this.tick();
  }
}
