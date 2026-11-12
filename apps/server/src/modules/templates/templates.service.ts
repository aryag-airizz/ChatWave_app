import { parameterFormat, templateVariables, validateTemplate, type TemplateContent, type TemplateDraft } from '@chatwave/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { isForeignKeyViolation, isUniqueViolation } from '../../kernel/db/errors';
import { MetaGraphFactory } from '../../kernel/meta-graph/meta-graph.module';
import { MetaApiError } from '../../kernel/meta-graph/meta.types';
import { ConnectionsService, type Connection } from '../connections/connections.service';
import { waConnections } from '../connections/schema';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { templates } from './schema';
import { fromMetaTemplate, META_STATUS, toMetaComponents } from './template-meta.mapper';

export type Template = typeof templates.$inferSelect;
const contentOf = (draft: TemplateDraft): TemplateContent => ({
  header: draft.header,
  body: draft.body,
  footer: draft.footer,
  buttons: draft.buttons,
  samples: draft.samples,
});
const headerAssetId = (content: TemplateContent) => (content.header.type === 'IMAGE' ? content.header.mediaAssetId : null);

@Injectable()
export class TemplatesService implements OnModuleInit {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly connections: ConnectionsService,
    private readonly media: MediaService,
    private readonly meta: MetaGraphFactory,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.media.registerUsageProvider(async (workspaceId, assetIds) => {
      const assetId = sql<string>`${templates.content}->'header'->>'mediaAssetId'`;
      const rows = await this.db
        .select({ assetId, count: sql<number>`count(*)::int` })
        .from(templates)
        .where(and(eq(templates.workspaceId, workspaceId), inArray(assetId, assetIds)))
        .groupBy(assetId);
      return new Map(rows.map((r) => [r.assetId, { templates: r.count }]));
    });
  }

  private async views(workspaceId: string, rows: Array<Template & { connectionLabel?: string | null }>) {
    const media = await this.media.viewsById(workspaceId, rows.map((t) => headerAssetId(t.content)));
    return rows.map((t) => ({
      id: t.id,
      connectionId: t.connectionId,
      connectionLabel: t.connectionLabel ?? null,
      name: t.name,
      language: t.language,
      category: t.category,
      status: t.status,
      rejectionReason: t.rejectionReason,
      quality: t.quality,
      content: t.content,
      variables: templateVariables(t.content),
      headerMedia: media.get(headerAssetId(t.content) ?? '') ?? null,
      submittedAt: t.submittedAt,
      updatedAt: t.updatedAt,
    }));
  }

  async list(workspaceId: string, filters: { status?: string; connectionId?: string } = {}) {
    const rows = await this.db
      .select({ template: templates, connectionLabel: waConnections.label })
      .from(templates)
      .innerJoin(waConnections, eq(waConnections.id, templates.connectionId))
      .where(
        and(
          eq(templates.workspaceId, workspaceId),
          filters.status ? eq(templates.status, filters.status as Template['status']) : undefined,
          filters.connectionId ? eq(templates.connectionId, filters.connectionId) : undefined,
        ),
      )
      .orderBy(desc(templates.updatedAt));
    return this.views(workspaceId, rows.map((r) => ({ ...r.template, connectionLabel: r.connectionLabel })));
  }

  async find(workspaceId: string, id: string): Promise<Template> {
    const [template] = await this.db
      .select()
      .from(templates)
      .where(and(eq(templates.id, id), eq(templates.workspaceId, workspaceId)))
      .limit(1);
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }

  async findMany(workspaceId: string, ids: string[]): Promise<Template[]> {
    if (ids.length === 0) return [];
    return this.db.select().from(templates).where(and(eq(templates.workspaceId, workspaceId), inArray(templates.id, ids)));
  }

  async get(workspaceId: string, id: string) {
    const template = await this.find(workspaceId, id);
    const connection = await this.connections.find(workspaceId, template.connectionId);
    return (await this.views(workspaceId, [{ ...template, connectionLabel: connection.label }]))[0]!;
  }

  private async draftValues(workspaceId: string, draft: TemplateDraft) {
    const connection = await this.connections.find(workspaceId, draft.connectionId);
    const assetId = draft.header.type === 'IMAGE' ? draft.header.mediaAssetId : null;
    if (assetId) await this.media.find(workspaceId, assetId);
    return {
      connectionId: connection.id,
      wabaId: connection.wabaId,
      name: draft.name,
      language: draft.language,
      category: draft.category,
      parameterFormat: parameterFormat(templateVariables(draft)),
      content: contentOf(draft),
    };
  }

  private nameTaken(): never {
    throw new ConflictException('A template with this name and language already exists on this WhatsApp account');
  }

  async create(workspaceId: string, userId: string, draft: TemplateDraft) {
    const values = await this.draftValues(workspaceId, draft);
    try {
      const [template] = await this.db.insert(templates).values({ ...values, workspaceId, createdBy: userId }).returning();
      return (await this.views(workspaceId, [template!]))[0]!;
    } catch (error) {
      if (isUniqueViolation(error)) this.nameTaken();
      throw error;
    }
  }

  async update(workspaceId: string, id: string, draft: TemplateDraft) {
    const existing = await this.find(workspaceId, id);
    if (existing.status !== 'draft' && existing.status !== 'rejected')
      throw new ConflictException('Only drafts and rejected templates can be edited. Duplicate this template to change it.');
    const values = await this.draftValues(workspaceId, draft);
    try {
      const [template] = await this.db
        .update(templates)
        // The Meta template ID is kept: a rejected template is resubmitted as an edit of the same template.
        .set({ ...values, status: 'draft', rejectionReason: null })
        .where(eq(templates.id, id))
        .returning();
      return (await this.views(workspaceId, [template!]))[0]!;
    } catch (error) {
      if (isUniqueViolation(error)) this.nameTaken();
      throw error;
    }
  }

  async duplicate(workspaceId: string, userId: string, id: string) {
    const source = await this.find(workspaceId, id);
    for (let attempt = 1; attempt <= 20; attempt++) {
      const name = `${source.name}_copy${attempt > 1 ? attempt : ''}`.slice(0, 512);
      try {
        const [copy] = await this.db
          .insert(templates)
          .values({
            workspaceId,
            connectionId: source.connectionId,
            wabaId: source.wabaId,
            name,
            language: source.language,
            category: source.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
            parameterFormat: source.parameterFormat,
            content: source.content,
            createdBy: userId,
          })
          .returning();
        return (await this.views(workspaceId, [copy!]))[0]!;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new ConflictException('Too many copies of this template. Rename one first.');
  }

  async remove(workspaceId: string, id: string) {
    const template = await this.find(workspaceId, id);
    try {
      await this.db.delete(templates).where(eq(templates.id, id));
    } catch (error) {
      if (isForeignKeyViolation(error))
        throw new ConflictException('This template is used by a campaign, so it cannot be deleted.');
      throw error;
    }
    if (template.metaTemplateId) {
      const connection = await this.connections.find(workspaceId, template.connectionId);
      await this.meta
        .for(this.connections.credentials(connection))
        .deleteTemplate(template.name, template.metaTemplateId)
        .catch((error: Error) => this.logger.warn(`Template ${template.name} was not deleted at Meta: ${error.message}`));
    }
  }

  /** Validates on the server, then submits directly to Meta (TPL-02, TPL-04). */
  async submit(workspaceId: string, id: string) {
    const template = await this.find(workspaceId, id);
    if (template.status !== 'draft' && template.status !== 'rejected')
      throw new ConflictException('This template has already been submitted.');
    const connection = await this.connections.find(workspaceId, template.connectionId);
    if (connection.status !== 'active')
      throw new ConflictException('Finish connecting this WhatsApp number before submitting templates.');

    const errors = validateTemplate({
      ...template.content,
      connectionId: template.connectionId,
      name: template.name,
      language: template.language,
      category: template.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
    }).filter((issue) => issue.level === 'error');
    if (errors.length > 0)
      throw new BadRequestException({ title: 'Fix these before submitting', errors: errors.map((e) => ({ field: e.field, message: e.message })) });

    await this.db.update(templates).set({ status: 'submitting', rejectionReason: null }).where(eq(templates.id, id));
    await this.processSubmit(id, true);
    return this.get(workspaceId, id);
  }

  async requestSync(workspaceId: string, connectionId: string) {
    const connection = await this.connections.find(workspaceId, connectionId);
    await this.processSync(connection.id);
  }

  // --- Direct API processing ---------------------------------------------

  /** Uploads the header sample if there is one and creates the template at Meta. */
  async processSubmit(templateId: string, finalAttempt: boolean) {
    const [template] = await this.db.select().from(templates).where(eq(templates.id, templateId)).limit(1);
    if (!template || template.status !== 'submitting') return;
    const connection = (await this.connections.findById(template.connectionId))!;
    const client = this.meta.for(this.connections.credentials(connection));

    try {
      const assetId = headerAssetId(template.content);
      const handle = assetId
        ? await this.media.headerHandle(await this.media.find(template.workspaceId, assetId), connection.id, client)
        : null;
      const payload = {
        name: template.name,
        language: template.language,
        category: template.category,
        parameter_format: template.parameterFormat === 'positional' ? ('POSITIONAL' as const) : ('NAMED' as const),
        components: toMetaComponents(template.content, handle),
      };
      // A template Meta already knows (rejected earlier) is edited in place; creating it again would clash on the name.
      let created = { id: template.metaTemplateId ?? '', status: 'PENDING', category: template.category };
      if (template.metaTemplateId) await client.editTemplate(template.metaTemplateId, payload);
      else created = await client.createTemplate(payload);
      await this.db
        .update(templates)
        .set({
          metaTemplateId: created.id,
          category: created.category ?? template.category,
          submittedAt: new Date(),
          // A fast approval webhook may already have moved the status on.
          status: sql`case when ${templates.status} = 'submitting' then ${META_STATUS[created.status] ?? 'pending'} else ${templates.status} end`,
        })
        .where(eq(templates.id, template.id));
    } catch (error) {
      // Meta rejected the request itself (bad format, duplicate name): show why and let the user fix it.
      const permanent = error instanceof MetaApiError && error.httpStatus < 500 && error.code !== 4;
      if (!permanent && !finalAttempt) throw error;
      const reason = error instanceof Error ? error.message : 'Submission failed';
      await this.db.update(templates).set({ status: 'rejected', rejectionReason: `Meta did not accept the submission: ${reason}` }).where(eq(templates.id, template.id));
    }
  }

  /** Imports templates that exist at Meta and refreshes the status of known ones (TPL-05, TPL-06). */
  async processSync(connectionId: string) {
    const connection = await this.connections.findById(connectionId);
    if (!connection || connection.status === 'disconnected') return;
    const remote = await this.meta.for(this.connections.credentials(connection)).listTemplates();

    for (const meta of remote) {
      const status = META_STATUS[meta.status] ?? 'pending';
      const content = fromMetaTemplate(meta);
      await this.db
        .insert(templates)
        .values({
          workspaceId: connection.workspaceId,
          connectionId: connection.id,
          wabaId: connection.wabaId,
          name: meta.name,
          language: meta.language,
          category: meta.category,
          parameterFormat: parameterFormat(templateVariables(content)),
          content,
          metaTemplateId: meta.id,
          status,
        })
        .onConflictDoUpdate({
          target: [templates.wabaId, templates.name, templates.language],
          // Keep our own content: it knows which library image the header uses.
          set: { metaTemplateId: meta.id, category: meta.category, status },
        });
    }
    this.logger.log(`Synced ${remote.length} templates for connection ${connection.label}`);
  }

  /** Applies a `message_template_status_update` webhook. */
  async applyStatusUpdate(connection: Connection, value: Record<string, unknown>) {
    const status = META_STATUS[String(value.event ?? '')];
    if (!status) return;
    const reason = value.reason && value.reason !== 'NONE' ? String(value.reason) : null;
    const byId = value.message_template_id ? eq(templates.metaTemplateId, String(value.message_template_id)) : undefined;
    const byName = and(
      eq(templates.name, String(value.message_template_name ?? '')),
      eq(templates.language, String(value.message_template_language ?? '')),
    );
    const scope = and(eq(templates.connectionId, connection.id), eq(templates.wabaId, connection.wabaId));
    const set = { status, rejectionReason: status === 'rejected' ? (reason ?? 'Rejected by Meta') : null };

    const changed = { id: templates.id, name: templates.name };
    let updated = byId ? await this.db.update(templates).set(set).where(and(scope, byId, ne(templates.status, status))).returning(changed) : [];
    if (updated.length === 0)
      updated = await this.db
        .update(templates)
        .set({ ...set, ...(value.message_template_id ? { metaTemplateId: String(value.message_template_id) } : {}) })
        // A repeated webhook changes nothing, so it does not notify twice.
        .where(and(scope, byName, ne(templates.status, status)))
        .returning(changed);

    const verdict = { approved: 'was approved', rejected: 'was rejected', paused: 'was paused by Meta', disabled: 'was disabled by Meta' }[status as string];
    for (const template of verdict ? updated : []) {
      await this.notifications.notifyRole(connection.workspaceId, 'content.manage', {
        kind: 'template',
        title: `Template “${template.name}” ${verdict}`,
        body: status === 'approved' ? 'It can now be used in campaigns and quick sends.' : (set.rejectionReason ?? 'It can no longer be sent.'),
        href: `/templates/${template.id}`,
      });
    }
  }

  async applyCategoryUpdate(connection: Connection, value: Record<string, unknown>) {
    if (!value.message_template_id || !value.new_category) return;
    await this.db
      .update(templates)
      .set({ category: String(value.new_category) })
      .where(and(eq(templates.connectionId, connection.id), eq(templates.metaTemplateId, String(value.message_template_id))));
  }
}
