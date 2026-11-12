import {
  campaignSettingsSchema,
  expandSchedule,
  planSendDays,
  resolveVariable,
  templateVariables,
  type CampaignSettings,
  type CreateCampaignInput,
  type UpdateCampaignInput,
  type UpdateStepInput,
} from '@chatwave/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { ConnectionsService } from '../connections/connections.service';
import { waConnections } from '../connections/schema';
import { ContactsService } from '../contacts/contacts.service';
import { ImportsService } from '../contacts/imports.service';
import { contacts } from '../contacts/schema';
import { normalisePhone } from '../contacts/phone';
import { MediaService } from '../media/media.service';
import { RatesService } from '../rates/rates.service';
import { SendingService } from '../sending/sending.service';
import { SchedulerService } from '../sending/scheduler.service';
import { messages } from '../sending/schema';
import { templates } from '../templates/schema';
import { TemplatesService, type Template } from '../templates/templates.service';
import { campaigns, campaignSteps, enrollments } from './schema';

export type Campaign = typeof campaigns.$inferSelect;
type Stats = Record<string, number>;

const emptySettings = (input: CreateCampaignInput): CampaignSettings =>
  campaignSettingsSchema.parse({ timezone: input.timezone, sendWindow: input.sendWindow });

const headerAssetOf = (template: Template) => (template.content.header.type === 'IMAGE' ? template.content.header.mediaAssetId : null);

@Injectable()
export class CampaignsService implements OnModuleInit {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly contactsService: ContactsService,
    private readonly imports: ImportsService,
    private readonly templatesService: TemplatesService,
    private readonly media: MediaService,
    private readonly sending: SendingService,
    private readonly rates: RatesService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.media.registerUsageProvider(async (workspaceId, assetIds) => {
      const rows = await this.db.select({ settings: campaigns.settings }).from(campaigns).where(eq(campaigns.workspaceId, workspaceId));
      const usage = new Map<string, { campaigns: number }>();
      for (const row of rows) {
        const used = new Set(row.settings.messages.map((m) => m.mediaAssetId).filter((id): id is string => !!id && assetIds.includes(id)));
        for (const id of used) usage.set(id, { campaigns: (usage.get(id)?.campaigns ?? 0) + 1 });
      }
      return usage;
    });
  }

  /** Message counts by status for each campaign, plus replies received. */
  private async stats(campaignIds: string[]): Promise<Map<string, Stats>> {
    const result = new Map<string, Stats>();
    if (campaignIds.length === 0) return result;
    const rows = await this.db
      .select({ campaignId: messages.campaignId, direction: messages.direction, status: messages.status, n: count() })
      .from(messages)
      .where(inArray(messages.campaignId, campaignIds))
      .groupBy(messages.campaignId, messages.direction, messages.status);
    for (const row of rows) {
      const stats = result.get(row.campaignId!) ?? {};
      const key = row.direction === 'in' ? 'replies' : row.status;
      stats[key] = (stats[key] ?? 0) + row.n;
      result.set(row.campaignId!, stats);
    }
    return result;
  }

  async list(workspaceId: string) {
    const rows = await this.db
      .select({
        campaign: campaigns,
        connectionLabel: waConnections.label,
        nextSendAt: sql<string | null>`(select min(s.scheduled_at) from campaign_steps s where s.campaign_id = ${campaigns.id} and s.status = 'scheduled')`,
        steps: sql<number>`(select count(*)::int from campaign_steps s where s.campaign_id = ${campaigns.id})`,
        enrolled: sql<number>`(select count(*)::int from enrollments e where e.campaign_id = ${campaigns.id})`,
      })
      .from(campaigns)
      .innerJoin(waConnections, eq(waConnections.id, campaigns.connectionId))
      .where(eq(campaigns.workspaceId, workspaceId))
      .orderBy(desc(campaigns.createdAt));
    const stats = await this.stats(rows.map((r) => r.campaign.id));
    return rows.map(({ campaign, ...rest }) => ({ ...campaign, ...rest, stats: stats.get(campaign.id) ?? {} }));
  }

  async find(workspaceId: string, id: string): Promise<Campaign> {
    const [campaign] = await this.db.select().from(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.workspaceId, workspaceId))).limit(1);
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  async get(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    const steps = await this.db
      .select({ step: campaignSteps, templateName: templates.name, category: templates.category })
      .from(campaignSteps)
      .innerJoin(templates, eq(templates.id, campaignSteps.templateId))
      .where(eq(campaignSteps.campaignId, id))
      .orderBy(asc(campaignSteps.position));
    const stepRows = await this.db
      .select({ stepId: messages.campaignStepId, status: messages.status, n: count() })
      .from(messages)
      .where(and(eq(messages.campaignId, id), eq(messages.direction, 'out')))
      .groupBy(messages.campaignStepId, messages.status);
    const byStep = new Map<string, Stats>();
    for (const row of stepRows) byStep.set(row.stepId ?? '', { ...byStep.get(row.stepId ?? ''), [row.status]: row.n });
    const [enrolled] = await this.db.select({ n: count() }).from(enrollments).where(eq(enrollments.campaignId, id));
    return {
      ...campaign,
      enrolled: enrolled?.n ?? 0,
      stats: (await this.stats([id])).get(id) ?? {},
      steps: steps.map(({ step, ...rest }) => ({ ...step, ...rest, stats: byStep.get(step.id) ?? {} })),
    };
  }

  async create(workspaceId: string, userId: string, input: CreateCampaignInput) {
    const connection = await this.connections.find(workspaceId, input.connectionId);
    const [campaign] = await this.db
      .insert(campaigns)
      .values({ workspaceId, connectionId: connection.id, name: input.name, settings: emptySettings(input), createdBy: userId })
      .returning();
    return campaign!;
  }

  private assertDraft(campaign: Campaign) {
    if (campaign.status !== 'draft') throw new ConflictException('This campaign has launched, so it can no longer be edited.');
  }

  /** Saves wizard progress; a draft can be left and picked up later (CMP-14). */
  async update(workspaceId: string, id: string, input: UpdateCampaignInput) {
    const campaign = await this.find(workspaceId, id);
    this.assertDraft(campaign);
    const { name, connectionId, ...settingsPatch } = input;
    if (connectionId) await this.connections.find(workspaceId, connectionId);
    const settings = campaignSettingsSchema.parse({ ...campaign.settings, ...settingsPatch });
    const [updated] = await this.db
      .update(campaigns)
      .set({ settings, ...(name ? { name } : {}), ...(connectionId ? { connectionId } : {}) })
      .where(eq(campaigns.id, id))
      .returning();
    return updated!;
  }

  async remove(workspaceId: string, id: string) {
    this.assertDraft(await this.find(workspaceId, id));
    await this.db.delete(campaigns).where(eq(campaigns.id, id));
  }

  /**
   * Everything the review screen shows before launch (CMP-07): audience counts and
   * exclusions, the dated list of sends, the estimated Meta cost, and anything
   * that still blocks the launch.
   */
  async preview(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    const { settings } = campaign;
    const issues: string[] = [];
    const warnings: string[] = [];

    const connection = await this.connections.find(workspaceId, campaign.connectionId);
    if (connection.status !== 'active') issues.push(`The WhatsApp number “${connection.label}” is not active. Check it in Settings → WhatsApp.`);

    let audience: Awaited<ReturnType<ContactsService['countAudience']>> | null = null;
    if (!settings.audience) issues.push('Choose who receives this campaign.');
    else {
      if (settings.audience.kind === 'import') {
        const file = await this.imports.find(workspaceId, settings.audience.importId);
        if (file.status !== 'completed') issues.push('The contact file is still being imported. Wait for it to finish.');
      }
      // A saved segment may have been deleted since the draft was made.
      audience = await this.contactsService.countAudience(workspaceId, settings.audience).catch(() => null);
      if (!audience) issues.push('The chosen segment no longer exists. Pick the audience again.');
      else if (audience.eligible === 0) issues.push('No contacts in this audience can receive messages.');
    }

    const templateRows = await this.templatesService.findMany(workspaceId, settings.messages.map((m) => m.templateId));
    const byId = new Map(templateRows.map((t) => [t.id, t]));
    if (settings.messages.length === 0) issues.push('Add at least one message template.');
    for (const message of settings.messages) {
      const template = byId.get(message.templateId);
      if (!template) {
        issues.push('A chosen template no longer exists. Pick another one.');
        continue;
      }
      if (template.connectionId !== campaign.connectionId) issues.push(`“${template.name}” belongs to a different WhatsApp number.`);
      if (template.status !== 'approved') issues.push(`“${template.name}” is ${template.status}. Only approved templates can be sent.`);
      if (template.content.header.type === 'IMAGE' && !(message.mediaAssetId ?? headerAssetOf(template)))
        issues.push(`Pick an image for “${template.name}”.`);
      for (const variable of templateVariables(template.content)) {
        const source = message.variableMap[variable];
        if (!source || (!source.value && !source.fallback)) issues.push(`Set a value for {{${variable}}} in “${template.name}”.`);
        else if (source.source === 'field' && !source.fallback)
          warnings.push(`{{${variable}}} in “${template.name}” has no fallback, so contacts without that field are skipped.`);
      }
    }

    if (settings.phases.length === 0) issues.push('Set when the campaign sends.');
    const schedule = expandSchedule(settings.phases, {
      timezone: settings.timezone,
      sendWindow: settings.sendWindow,
      templateIds: settings.messages.map((m) => m.templateId),
    });
    const now = Date.now();
    if (schedule.some((send) => Date.parse(send.at) < now - 60_000))
      warnings.push('Some sends are dated in the past. They go out as soon as the campaign launches.');
    if (schedule.some((send) => send.movedByWindow))
      warnings.push('Some sends fall outside the daily send window and were moved to the next window.');

    const eligible = audience?.eligible ?? 0;
    // More recipients than the number's 24-hour limit: each send is spread over days (CMP-08).
    const spreadDays = planSendDays(eligible, connection.messagingLimit).length;
    if (spreadDays > 1)
      warnings.push(
        `This number can start ${connection.messagingLimit!.toLocaleString('en-IN')} conversations a day, so each send is spread over ${spreadDays} days. Contacts who replied most recently go first.`,
      );
    const sends = await Promise.all(
      schedule.map(async (send) => {
        const template = send.templateId ? byId.get(send.templateId) : undefined;
        return {
          ...send,
          templateName: template?.name ?? null,
          category: template?.category ?? null,
          recipients: eligible,
          spreadDays,
          estimatedCostPaise: template ? await this.rates.estimate(template.category, eligible) : 0,
        };
      }),
    );
    if (settings.phases.length > 0 && settings.messages.length > 0 && sends.some((s) => !s.templateName))
      issues.push('A frequency phase uses a template that is not in the message list.');

    return {
      audience,
      sends,
      totalMessages: sends.length * eligible,
      estimatedCostPaise: sends.reduce((sum, s) => sum + s.estimatedCostPaise, 0),
      issues: [...new Set(issues)],
      warnings: [...new Set(warnings)],
    };
  }

  /** Enrols the audience, expands the schedule into dated steps and starts the campaign (CMP-10). */
  async launch(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    this.assertDraft(campaign);
    const preview = await this.preview(workspaceId, id);
    if (preview.issues.length > 0)
      throw new BadRequestException({ title: 'This campaign is not ready to launch', errors: preview.issues.map((message) => ({ field: 'review', message })) });

    const { settings } = campaign;
    const templateRows = await this.templatesService.findMany(workspaceId, settings.messages.map((m) => m.templateId));
    const byId = new Map(templateRows.map((t) => [t.id, t]));
    const inAudience = await this.contactsService.audienceCondition(workspaceId, settings.audience!);

    await this.db.transaction(async (tx) => {
      // Guards against a double click launching twice.
      const [locked] = await tx
        .update(campaigns)
        .set({ status: 'running', launchedAt: new Date(), type: preview.sends.length > 1 ? 'journey' : 'broadcast' })
        .where(and(eq(campaigns.id, id), eq(campaigns.status, 'draft')))
        .returning({ id: campaigns.id });
      if (!locked) throw new ConflictException('This campaign has already launched.');

      await tx.insert(enrollments).select(
        tx
          .select({
            id: sql<string>`gen_random_uuid()`.as('id'),
            workspaceId: sql<string>`${workspaceId}::uuid`.as('workspace_id'),
            campaignId: sql<string>`${id}::uuid`.as('campaign_id'),
            contactId: contacts.id,
            status: sql<'active'>`'active'`.as('status'),
            stoppedReason: sql<null>`null`.as('stopped_reason'),
            createdAt: sql<Date>`now()`.as('created_at'),
            updatedAt: sql<Date>`now()`.as('updated_at'),
          })
          .from(contacts)
          .where(
            and(
              eq(contacts.workspaceId, workspaceId),
              eq(contacts.status, 'active'),
              eq(contacts.marketingOptOut, false),
              inAudience,
            ),
          ),
      );

      await tx.insert(campaignSteps).values(
        preview.sends.map((send, position) => {
          const message = settings.messages.find((m) => m.templateId === send.templateId)!;
          return {
            workspaceId,
            campaignId: id,
            position,
            templateId: message.templateId,
            mediaAssetId: message.mediaAssetId ?? headerAssetOf(byId.get(message.templateId)!),
            variableMap: message.variableMap,
            scheduledAt: new Date(send.at),
          };
        }),
      );
    });

    await this.scheduler.tick();
    return this.get(workspaceId, id);
  }

  /** Sends every message of the campaign to a few internal numbers before launch (CMP-09). */
  async testSend(workspaceId: string, userId: string, id: string, phones: string[]) {
    const campaign = await this.find(workspaceId, id);
    const connection = await this.connections.find(workspaceId, campaign.connectionId);
    if (connection.status !== 'active') throw new ConflictException('This WhatsApp number is not active.');
    const { messages: campaignMessages } = campaign.settings;
    if (campaignMessages.length === 0) throw new BadRequestException('Add a message before sending a test.');
    const byId = new Map((await this.templatesService.findMany(workspaceId, campaignMessages.map((m) => m.templateId))).map((t) => [t.id, t]));

    const rejected: Array<{ phone: string; reason: string }> = [];
    let queued = 0;
    for (const raw of phones) {
      const phone = normalisePhone(raw);
      if (!phone) {
        rejected.push({ phone: raw, reason: 'Not a valid phone number' });
        continue;
      }
      const contact = await this.contactsService.findOrCreateByPhone(workspaceId, phone, null, 'Test send');
      if (contact.status !== 'active') {
        rejected.push({ phone: raw, reason: 'Opted out or blocked' });
        continue;
      }
      for (const message of campaignMessages) {
        const template = byId.get(message.templateId);
        if (!template || template.status !== 'approved') throw new ConflictException('Every template must be approved before a test can be sent.');
        const fields = { name: contact.name, phone: contact.phoneE164, attributes: contact.attributes };
        await this.sending.queueDirect({
          workspaceId,
          connectionId: connection.id,
          contactId: contact.id,
          type: 'template',
          templateId: template.id,
          mediaAssetId: message.mediaAssetId ?? headerAssetOf(template),
          // A test contact rarely has the real fields, so fall back to the template's sample values.
          variables: Object.fromEntries(
            templateVariables(template.content).map((v) => [v, resolveVariable(message.variableMap[v], fields) || template.content.samples[v] || v]),
          ),
          category: template.category,
          sentBy: userId,
        });
        queued++;
      }
    }
    return { queued, rejected };
  }

  /** Changes or cancels a send that has not started yet (CMP-15). */
  async updateStep(workspaceId: string, id: string, stepId: string, input: UpdateStepInput) {
    const campaign = await this.find(workspaceId, id);
    if (campaign.status !== 'running' && campaign.status !== 'paused') throw new ConflictException('Only sends of a live campaign can be changed.');
    const set: Partial<typeof campaignSteps.$inferInsert> = {};
    if (input.cancel) set.status = 'cancelled';
    if (input.scheduledAt) {
      if (Date.parse(input.scheduledAt) < Date.now() - 60_000) throw new BadRequestException('Pick a time in the future.');
      set.scheduledAt = new Date(input.scheduledAt);
    }
    if (input.templateId) {
      const message = campaign.settings.messages.find((m) => m.templateId === input.templateId);
      if (!message) throw new BadRequestException('Choose one of the templates set up in this campaign.');
      const template = await this.templatesService.find(workspaceId, input.templateId);
      if (template.status !== 'approved') throw new ConflictException('That template is no longer approved.');
      Object.assign(set, { templateId: template.id, variableMap: message.variableMap, mediaAssetId: message.mediaAssetId ?? headerAssetOf(template) });
    }
    // Only a send still waiting can change; one that has started is left alone.
    const [step] = await this.db
      .update(campaignSteps)
      .set(set)
      .where(and(eq(campaignSteps.id, stepId), eq(campaignSteps.campaignId, id), eq(campaignSteps.status, 'scheduled')))
      .returning({ id: campaignSteps.id });
    if (!step) throw new ConflictException('This send has already started, so it can no longer be changed.');
    await this.scheduler.tick();
    return this.get(workspaceId, id);
  }

  async pause(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    if (campaign.status !== 'running') throw new ConflictException('Only a running campaign can be paused.');
    await this.db.update(campaigns).set({ status: 'paused' }).where(eq(campaigns.id, id));
    return this.get(workspaceId, id);
  }

  async resume(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    if (campaign.status !== 'paused') throw new ConflictException('Only a paused campaign can be resumed.');
    await this.db.update(campaigns).set({ status: 'running' }).where(eq(campaigns.id, id));
    await this.scheduler.resume(id);
    return this.get(workspaceId, id);
  }

  async cancel(workspaceId: string, id: string) {
    const campaign = await this.find(workspaceId, id);
    if (campaign.status !== 'running' && campaign.status !== 'paused')
      throw new ConflictException('Only a running or paused campaign can be cancelled.');
    await this.db.transaction(async (tx) => {
      await tx.update(campaigns).set({ status: 'cancelled', completedAt: new Date() }).where(eq(campaigns.id, id));
      await tx.update(campaignSteps).set({ status: 'cancelled' }).where(and(eq(campaignSteps.campaignId, id), inArray(campaignSteps.status, ['scheduled', 'sending'])));
      await tx
        .update(messages)
        .set({ status: 'skipped', errorMessage: 'Campaign cancelled' })
        .where(and(eq(messages.campaignId, id), eq(messages.status, 'queued')));
    });
    return this.get(workspaceId, id);
  }

  /** Stops the rest of the sequence for a contact who replied, where the campaign asks for it (CMP-05). */
  async stopOnReply(contactId: string) {
    await this.db
      .update(enrollments)
      .set({ status: 'stopped', stoppedReason: 'replied' })
      .where(
        and(
          eq(enrollments.contactId, contactId),
          eq(enrollments.status, 'active'),
          sql`exists (select 1 from campaigns c where c.id = ${enrollments.campaignId} and coalesce((c.settings->'rules'->>'stopOnReply')::boolean, true))`,
        ),
      );
  }

  /** Stops every sequence for a contact, for example after an opt-out. */
  async stopAll(contactId: string, reason: string) {
    await this.db
      .update(enrollments)
      .set({ status: 'stopped', stoppedReason: reason })
      .where(and(eq(enrollments.contactId, contactId), eq(enrollments.status, 'active')));
  }
}
