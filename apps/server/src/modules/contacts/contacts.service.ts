import type { Audience, ContactStatus, CreateContactInput, SegmentCondition, SegmentInput, SegmentRules } from '@chatwave/contracts';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, exists, gt, ilike, inArray, isNull, lte, ne, not, or, sql, type SQL } from 'drizzle-orm';
import { CryptoService } from '../../kernel/crypto/crypto.service';
import { isUniqueViolation } from '../../kernel/db/errors';
import { campaigns, enrollments } from '../campaigns/schema';
import { messages } from '../sending/schema';
import { templates } from '../templates/schema';
import { DB, type Database, type Tx } from '../../kernel/db/db.module';
import { toCsv } from './file-parser';
import { normalisePhone } from './phone';
import { contacts, contactTags, importContacts, segments, suppressions, tags } from './schema';

export type Contact = typeof contacts.$inferSelect;

@Injectable()
export class ContactsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly crypto: CryptoService,
  ) {}

  private hasTag(tagIds: string[]): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(contactTags)
        .where(and(eq(contactTags.contactId, contacts.id), inArray(contactTags.tagId, tagIds))),
    );
  }

  private condition(rule: SegmentCondition): SQL {
    switch (rule.field) {
      case 'tag':
        return rule.op === 'has' ? this.hasTag([rule.tagId]) : not(this.hasTag([rule.tagId]));
      case 'status':
        return rule.op === 'is' ? eq(contacts.status, rule.value) : ne(contacts.status, rule.value);
      case 'attribute': {
        const value = sql`${contacts.attributes}->>${rule.key}`;
        if (rule.op === 'equals') return sql`lower(${value}) = lower(${rule.value})`;
        if (rule.op === 'contains') return sql`${value} ilike ${'%' + rule.value + '%'}`;
        return rule.op === 'is_set' ? sql`coalesce(${value}, '') <> ''` : sql`coalesce(${value}, '') = ''`;
      }
      case 'last_reply': {
        const since = new Date(Date.now() - rule.days * 86_400_000);
        return rule.op === 'within_days' ? gt(contacts.lastInboundAt, since) : or(isNull(contacts.lastInboundAt), lte(contacts.lastInboundAt, since))!;
      }
      case 'campaign': {
        const enrolled = exists(
          this.db
            .select({ one: sql`1` })
            .from(enrollments)
            .where(and(eq(enrollments.contactId, contacts.id), eq(enrollments.campaignId, rule.campaignId))),
        );
        return rule.op === 'in' ? enrolled : not(enrolled);
      }
    }
  }

  /** Compiles segment rules to one SQL filter over contacts (CNT-05). */
  segmentCondition(rules: SegmentRules): SQL {
    const parts = rules.conditions.map((rule) => this.condition(rule));
    return (rules.match === 'any' ? or(...parts) : and(...parts))!;
  }

  /** The filter that selects a campaign audience from the contacts table (CMP-06). */
  async audienceCondition(workspaceId: string, audience: Audience): Promise<SQL | undefined> {
    if (audience.kind === 'segment') return this.segmentCondition((await this.findSegment(workspaceId, audience.segmentId)).rules);
    if (audience.kind === 'tags') return this.hasTag(audience.tagIds);
    if (audience.kind === 'import')
      return exists(
        this.db
          .select({ one: sql`1` })
          .from(importContacts)
          .where(and(eq(importContacts.contactId, contacts.id), eq(importContacts.importId, audience.importId))),
      );
    return undefined;
  }

  /** Audience size and who is left out, for the pre-launch review (CMP-07). */
  async countAudience(workspaceId: string, audience: Audience) {
    return this.countWhere(workspaceId, await this.audienceCondition(workspaceId, audience));
  }

  private async countWhere(workspaceId: string, condition: SQL | undefined) {
    const rows = await this.db
      .select({ status: contacts.status, optOut: contacts.marketingOptOut, n: count() })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), condition))
      .groupBy(contacts.status, contacts.marketingOptOut);
    const result = { total: 0, eligible: 0, optedOut: 0, invalid: 0 };
    for (const row of rows) {
      result.total += row.n;
      if (row.status === 'invalid' || row.status === 'blocked') result.invalid += row.n;
      else if (row.status === 'opted_out' || row.optOut) result.optedOut += row.n;
      else result.eligible += row.n;
    }
    return result;
  }

  // --- Segments ----------------------------------------------------------

  async findSegment(workspaceId: string, id: string) {
    const [segment] = await this.db.select().from(segments).where(and(eq(segments.id, id), eq(segments.workspaceId, workspaceId))).limit(1);
    if (!segment) throw new NotFoundException('Segment not found');
    return segment;
  }

  /** Saved segments with the number of contacts each matches right now. */
  async listSegments(workspaceId: string) {
    const rows = await this.db.select().from(segments).where(eq(segments.workspaceId, workspaceId)).orderBy(segments.name);
    return Promise.all(rows.map(async (segment) => ({ ...segment, counts: await this.countWhere(workspaceId, this.segmentCondition(segment.rules)) })));
  }

  previewSegment(workspaceId: string, rules: SegmentRules) {
    return this.countWhere(workspaceId, this.segmentCondition(rules));
  }

  async saveSegment(workspaceId: string, input: SegmentInput, id?: string) {
    try {
      const [segment] = id
        ? await this.db.update(segments).set(input).where(and(eq(segments.id, id), eq(segments.workspaceId, workspaceId))).returning()
        : await this.db.insert(segments).values({ ...input, workspaceId }).returning();
      if (!segment) throw new NotFoundException('Segment not found');
      return segment;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A segment with this name already exists');
      throw error;
    }
  }

  async removeSegment(workspaceId: string, id: string) {
    await this.db.delete(segments).where(and(eq(segments.id, id), eq(segments.workspaceId, workspaceId)));
  }

  /** A contact's recent messages and campaign memberships, for the profile page (CNT-07). */
  async activity(workspaceId: string, id: string) {
    await this.find(workspaceId, id);
    const [timeline, memberships] = await Promise.all([
      this.db
        .select({
          id: messages.id,
          direction: messages.direction,
          type: messages.type,
          text: messages.text,
          status: messages.status,
          errorMessage: messages.errorMessage,
          templateName: templates.name,
          campaignName: campaigns.name,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .leftJoin(templates, eq(templates.id, messages.templateId))
        .leftJoin(campaigns, eq(campaigns.id, messages.campaignId))
        .where(and(eq(messages.workspaceId, workspaceId), eq(messages.contactId, id)))
        .orderBy(desc(messages.createdAt))
        .limit(50),
      this.db
        .select({ campaignId: campaigns.id, name: campaigns.name, campaignStatus: campaigns.status, status: enrollments.status, stoppedReason: enrollments.stoppedReason, enrolledAt: enrollments.createdAt })
        .from(enrollments)
        .innerJoin(campaigns, eq(campaigns.id, enrollments.campaignId))
        .where(and(eq(enrollments.workspaceId, workspaceId), eq(enrollments.contactId, id)))
        .orderBy(desc(enrollments.createdAt)),
    ]);
    return { timeline, campaigns: memberships };
  }

  private async tagsFor(contactIds: string[]) {
    const byContact = new Map<string, Array<{ id: string; name: string }>>();
    if (contactIds.length === 0) return byContact;
    const rows = await this.db
      .select({ contactId: contactTags.contactId, id: tags.id, name: tags.name })
      .from(contactTags)
      .innerJoin(tags, eq(tags.id, contactTags.tagId))
      .where(inArray(contactTags.contactId, contactIds))
      .orderBy(tags.name);
    for (const row of rows) byContact.set(row.contactId, [...(byContact.get(row.contactId) ?? []), { id: row.id, name: row.name }]);
    return byContact;
  }

  async list(workspaceId: string, query: { search?: string; tagId?: string; status?: string; page: number; limit: number }) {
    const term = query.search ? `%${query.search}%` : null;
    const where = and(
      eq(contacts.workspaceId, workspaceId),
      term ? or(ilike(contacts.name, term), ilike(contacts.phoneE164, term)) : undefined,
      query.status ? eq(contacts.status, query.status as ContactStatus) : undefined,
      query.tagId ? this.hasTag([query.tagId]) : undefined,
    );
    const [rows, [total]] = await Promise.all([
      this.db.select().from(contacts).where(where).orderBy(desc(contacts.createdAt), contacts.id).limit(query.limit).offset((query.page - 1) * query.limit),
      this.db.select({ n: count() }).from(contacts).where(where),
    ]);
    const tagMap = await this.tagsFor(rows.map((r) => r.id));
    return { items: rows.map((c) => ({ ...c, tags: tagMap.get(c.id) ?? [] })), total: total?.n ?? 0, page: query.page, limit: query.limit };
  }

  async find(workspaceId: string, id: string): Promise<Contact> {
    const [contact] = await this.db.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.workspaceId, workspaceId))).limit(1);
    if (!contact) throw new NotFoundException('Contact not found');
    return contact;
  }

  async findById(id: string): Promise<Contact | null> {
    const [contact] = await this.db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
    return contact ?? null;
  }

  async get(workspaceId: string, id: string) {
    const contact = await this.find(workspaceId, id);
    return { ...contact, tags: (await this.tagsFor([id])).get(id) ?? [] };
  }

  /** Returns tag IDs for the given names, creating tags that do not exist yet. */
  async ensureTags(workspaceId: string, names: string[], tx: Tx = this.db): Promise<string[]> {
    const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    if (unique.length === 0) return [];
    await tx.insert(tags).values(unique.map((name) => ({ workspaceId, name }))).onConflictDoNothing();
    const rows = await tx.select({ id: tags.id }).from(tags).where(and(eq(tags.workspaceId, workspaceId), inArray(tags.name, unique)));
    return rows.map((r) => r.id);
  }

  async listTags(workspaceId: string) {
    return this.db
      .select({ id: tags.id, name: tags.name, contacts: sql<number>`count(${contactTags.contactId})::int` })
      .from(tags)
      .leftJoin(contactTags, eq(contactTags.tagId, tags.id))
      .where(eq(tags.workspaceId, workspaceId))
      .groupBy(tags.id)
      .orderBy(tags.name);
  }

  /** Custom attribute keys in use, offered as template variable sources (CNT-04). */
  async attributeKeys(workspaceId: string): Promise<string[]> {
    const result = await this.db.execute<{ key: string }>(
      sql`select distinct jsonb_object_keys(attributes) as key from (select attributes from contacts where workspace_id = ${workspaceId} order by created_at desc limit 2000) recent order by key limit 100`,
    );
    return result.rows.map((r) => r.key);
  }

  async create(workspaceId: string, input: CreateContactInput) {
    const phone = normalisePhone(input.phone);
    if (!phone) throw new ConflictException('That phone number is not valid. Include the country code, like +91 98470 12345.');
    if (await this.isSuppressed(workspaceId, phone))
      throw new ConflictException('This number opted out earlier, so it cannot be added again.');
    const [contact] = await this.db
      .insert(contacts)
      .values({ workspaceId, phoneE164: phone, name: input.name || null, consentSource: input.consentSource, consentAt: new Date() })
      .onConflictDoNothing()
      .returning();
    if (!contact) throw new ConflictException('A contact with this number already exists');
    await this.setTags(workspaceId, contact.id, input.tags);
    return this.get(workspaceId, contact.id);
  }

  async setTags(workspaceId: string, contactId: string, names: string[]) {
    const tagIds = await this.ensureTags(workspaceId, names);
    await this.db.transaction(async (tx) => {
      await tx.delete(contactTags).where(eq(contactTags.contactId, contactId));
      if (tagIds.length > 0) await tx.insert(contactTags).values(tagIds.map((tagId) => ({ contactId, tagId })));
    });
  }

  async update(workspaceId: string, id: string, input: { name?: string | null; tags?: string[] }) {
    await this.find(workspaceId, id);
    if (input.name !== undefined) await this.db.update(contacts).set({ name: input.name || null }).where(eq(contacts.id, id));
    if (input.tags) await this.setTags(workspaceId, id, input.tags);
    return this.get(workspaceId, id);
  }

  /** Finds the contact for an inbound message, creating one for an unknown number. */
  async findOrCreateByPhone(workspaceId: string, phoneE164: string, name: string | null, consentSource: string): Promise<Contact> {
    const [created] = await this.db
      .insert(contacts)
      .values({ workspaceId, phoneE164, name, consentSource, consentAt: new Date() })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    const [existing] = await this.db.select().from(contacts).where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.phoneE164, phoneE164))).limit(1);
    if (existing && !existing.name && name) await this.db.update(contacts).set({ name }).where(eq(contacts.id, existing.id));
    return existing!;
  }

  async touchInbound(contactId: string, at: Date) {
    await this.db.update(contacts).set({ lastInboundAt: at }).where(eq(contacts.id, contactId));
  }

  phoneHash(phoneE164: string) {
    return this.crypto.sha256(phoneE164);
  }

  async isSuppressed(workspaceId: string, phoneE164: string) {
    const [row] = await this.db
      .select({ id: suppressions.id })
      .from(suppressions)
      .where(and(eq(suppressions.workspaceId, workspaceId), eq(suppressions.phoneHash, this.phoneHash(phoneE164))))
      .limit(1);
    return !!row;
  }

  async suppressedHashes(workspaceId: string): Promise<Set<string>> {
    const rows = await this.db.select({ hash: suppressions.phoneHash }).from(suppressions).where(eq(suppressions.workspaceId, workspaceId));
    return new Set(rows.map((r) => r.hash));
  }

  /** Adds a contact to the suppression list; the sending engine checks it on every send (CNT-06). */
  async suppress(contact: Contact, reason: 'opt_out' | 'invalid' | 'blocked', source: string) {
    const status: ContactStatus = reason === 'opt_out' ? 'opted_out' : reason;
    await this.db.transaction(async (tx) => {
      await tx.update(contacts).set({ status, marketingOptOut: reason === 'opt_out' ? true : contact.marketingOptOut }).where(eq(contacts.id, contact.id));
      await tx
        .insert(suppressions)
        .values({ workspaceId: contact.workspaceId, phoneHash: this.phoneHash(contact.phoneE164), reason, source })
        .onConflictDoNothing();
    });
  }

  /** Meta reported that the contact stopped marketing messages; utility messages stay allowed. */
  async setMarketingOptOut(contactId: string, optOut: boolean) {
    await this.db.update(contacts).set({ marketingOptOut: optOut }).where(eq(contacts.id, contactId));
  }

  /** Puts a contact back on the list, for example after they ask to hear from the business again. */
  async resubscribe(workspaceId: string, id: string) {
    const contact = await this.find(workspaceId, id);
    await this.db.transaction(async (tx) => {
      await tx.update(contacts).set({ status: 'active', marketingOptOut: false }).where(eq(contacts.id, id));
      await tx.delete(suppressions).where(and(eq(suppressions.workspaceId, workspaceId), eq(suppressions.phoneHash, this.phoneHash(contact.phoneE164))));
    });
    return this.get(workspaceId, id);
  }

  async exportCsv(workspaceId: string): Promise<string> {
    const rows = await this.db.select().from(contacts).where(eq(contacts.workspaceId, workspaceId)).orderBy(contacts.createdAt).limit(200_000);
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r.attributes)))].sort();
    return toCsv([
      ['phone', 'name', 'status', 'marketing_opt_out', 'consent_source', 'consent_at', ...keys],
      ...rows.map((r) => [r.phoneE164, r.name, r.status, r.marketingOptOut, r.consentSource, r.consentAt?.toISOString(), ...keys.map((k) => r.attributes[k])]),
    ]);
  }
}
