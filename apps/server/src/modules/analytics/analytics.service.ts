import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { CampaignsService } from '../campaigns/campaigns.service';
import { campaignSteps } from '../campaigns/schema';
import { toCsv } from '../contacts/file-parser';
import { contacts } from '../contacts/schema';
import { IdentityService } from '../identity/identity.service';
import { messages } from '../sending/schema';
import { templates } from '../templates/schema';

const SERIES_DAYS = 14;
const TOTALS_DAYS = 30;

@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly identity: IdentityService,
    private readonly campaignsService: CampaignsService,
  ) {}

  /** Dashboard figures: setup progress, 30-day totals and a 14-day daily series. */
  async overview(workspaceId: string) {
    const { timezone } = await this.identity.getWorkspace(workspaceId);

    const setup = await this.db.execute<{ connections: number; templates: number; contacts: number; campaigns: number; unread: number }>(sql`
      select
        (select count(*)::int from wa_connections where workspace_id = ${workspaceId} and status = 'active') as connections,
        (select count(*)::int from templates where workspace_id = ${workspaceId} and status = 'approved') as templates,
        (select count(*)::int from contacts where workspace_id = ${workspaceId}) as contacts,
        (select count(*)::int from campaigns where workspace_id = ${workspaceId} and status <> 'draft') as campaigns,
        (select coalesce(sum(unread_count), 0)::int from conversations where workspace_id = ${workspaceId} and state = 'open') as unread`);

    const totals = await this.db.execute<{ sent: number; delivered: number; read: number; failed: number; replies: number }>(sql`
      select
        count(*) filter (where direction = 'out' and status in ('sent', 'delivered', 'read'))::int as sent,
        count(*) filter (where direction = 'out' and status in ('delivered', 'read'))::int as delivered,
        count(*) filter (where direction = 'out' and status = 'read')::int as read,
        count(*) filter (where direction = 'out' and status = 'failed')::int as failed,
        count(*) filter (where direction = 'in')::int as replies
      from messages
      where workspace_id = ${workspaceId} and created_at > now() - make_interval(days => ${TOTALS_DAYS})`);

    const series = await this.db.execute<{ day: string; sent: number; delivered: number; read: number; replies: number }>(sql`
      with days as (
        select generate_series((now() at time zone ${timezone})::date - ${SERIES_DAYS - 1}::int, (now() at time zone ${timezone})::date, interval '1 day')::date as day
      )
      select to_char(d.day, 'YYYY-MM-DD') as day,
        count(m.id) filter (where m.direction = 'out' and m.status in ('sent', 'delivered', 'read'))::int as sent,
        count(m.id) filter (where m.direction = 'out' and m.status in ('delivered', 'read'))::int as delivered,
        count(m.id) filter (where m.direction = 'out' and m.status = 'read')::int as read,
        count(m.id) filter (where m.direction = 'in')::int as replies
      from days d
      left join messages m on m.workspace_id = ${workspaceId} and (m.created_at at time zone ${timezone})::date = d.day
      group by d.day order by d.day`);

    const campaigns = await this.campaignsService.list(workspaceId);
    return {
      setup: setup.rows[0]!,
      totals: totals.rows[0]!,
      series: series.rows,
      recentCampaigns: campaigns.slice(0, 5),
    };
  }

  /** Message-level results for a campaign as CSV (RPT-05). */
  async campaignCsv(workspaceId: string, campaignId: string) {
    await this.campaignsService.find(workspaceId, campaignId);
    const rows = await this.db
      .select({
        phone: contacts.phoneE164,
        name: contacts.name,
        step: campaignSteps.position,
        template: templates.name,
        status: messages.status,
        error: messages.errorMessage,
        sentAt: messages.sentAt,
        deliveredAt: messages.deliveredAt,
        readAt: messages.readAt,
      })
      .from(messages)
      .innerJoin(contacts, eq(contacts.id, messages.contactId))
      .leftJoin(campaignSteps, eq(campaignSteps.id, messages.campaignStepId))
      .leftJoin(templates, eq(templates.id, messages.templateId))
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.campaignId, campaignId), eq(messages.direction, 'out')))
      .orderBy(asc(campaignSteps.position), asc(contacts.phoneE164))
      .limit(500_000);
    return toCsv([
      ['phone', 'name', 'send', 'template', 'status', 'detail', 'sent_at', 'delivered_at', 'read_at'],
      ...rows.map((r) => [r.phone, r.name, r.step == null ? '' : r.step + 1, r.template, r.status, r.error, r.sentAt?.toISOString(), r.deliveredAt?.toISOString(), r.readAt?.toISOString()]),
    ]);
  }
}
