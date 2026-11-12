import { guessColumnTarget, type CommitImportInput } from '@chatwave/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DB, type Database } from '../../kernel/db/db.module';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../../kernel/storage/storage.service';
import { ContactsService } from './contacts.service';
import { MAX_IMPORT_ROWS, parseSpreadsheet, sniffSpreadsheet, toCsv } from './file-parser';
import { normalisePhone } from './phone';
import { contacts, contactTags, importContacts, imports, type ImportReject } from './schema';

export type ImportRow = typeof imports.$inferSelect;

const PREVIEW_ROWS = 20;
const CHUNK = 1_000;
const MAX_REJECTS = 5_000;

@Injectable()
export class ImportsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly storage: StorageService,
    private readonly contactsService: ContactsService,
    private readonly notifications: NotificationsService,
  ) {}

  private view(row: ImportRow) {
    const { fileKey: _key, rejects, ...rest } = row;
    return { ...rest, rejectCount: rejects.length };
  }

  /** Stores an uploaded file and returns its columns with a preview, ready for mapping (CNT-01). */
  async upload(workspaceId: string, userId: string, file: { name: string; bytes: Buffer }) {
    const source = sniffSpreadsheet(file.name, file.bytes);
    if (!source) throw new BadRequestException('Upload a CSV or Excel (.xlsx) file.');
    const parsed = await parseSpreadsheet(file.bytes, source).catch(() => {
      throw new BadRequestException('This file could not be read. Save it again as CSV or .xlsx and retry.');
    });
    if (parsed.headers.length === 0 || parsed.rows.length === 0)
      throw new BadRequestException('The file needs a header row and at least one contact.');
    if (parsed.rows.length > MAX_IMPORT_ROWS)
      throw new BadRequestException(`A file can hold up to ${MAX_IMPORT_ROWS.toLocaleString('en-IN')} contacts. Split it and import each part.`);

    const fileKey = `${workspaceId}/imports/${randomUUID()}.${source}`;
    await this.storage.put(fileKey, file.bytes, { public: false });
    const [row] = await this.db
      .insert(imports)
      .values({ workspaceId, fileName: file.name.slice(0, 200), fileKey, source, headers: parsed.headers, total: parsed.rows.length, createdBy: userId })
      .returning();

    const suggestedMapping: Record<string, string> = {};
    let phoneTaken = false;
    let nameTaken = false;
    for (const header of parsed.headers) {
      let target = guessColumnTarget(header);
      // Only one column can be the phone number or the name.
      if (target === 'phone') target = phoneTaken ? `attr:${header.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` : ((phoneTaken = true), 'phone');
      if (target === 'name') target = nameTaken ? 'skip' : ((nameTaken = true), 'name');
      suggestedMapping[header] = target;
    }
    return { ...this.view(row!), preview: parsed.rows.slice(0, PREVIEW_ROWS), suggestedMapping };
  }

  async find(workspaceId: string, id: string): Promise<ImportRow> {
    const [row] = await this.db.select().from(imports).where(and(eq(imports.id, id), eq(imports.workspaceId, workspaceId))).limit(1);
    if (!row) throw new NotFoundException('Import not found');
    return row;
  }

  async get(workspaceId: string, id: string) {
    return this.view(await this.find(workspaceId, id));
  }

  async list(workspaceId: string) {
    const rows = await this.db.select().from(imports).where(eq(imports.workspaceId, workspaceId)).orderBy(desc(imports.createdAt)).limit(50);
    return rows.map((r) => this.view(r));
  }

  /** Records the mapping and consent statement, then processes the file directly in the API (CNT-03). */
  async commit(workspaceId: string, id: string, input: CommitImportInput) {
    const row = await this.find(workspaceId, id);
    if (row.status !== 'uploaded') throw new ConflictException('This import has already started.');
    const targets = Object.values(input.mapping);
    if (targets.filter((t) => t === 'phone').length !== 1)
      throw new BadRequestException('Choose exactly one column as the phone number.');
    if (targets.filter((t) => t === 'name').length > 1) throw new BadRequestException('Only one column can be the name.');

    await this.db
      .update(imports)
      .set({ mapping: input.mapping, consentSource: input.consentSource, tags: input.tags, defaultCountry: input.defaultCountry, status: 'processing' })
      .where(eq(imports.id, id));
    // Queue-free MVP: process this import in the API request. For very large files, move to a worker later.
    await this.process(id);
    return this.get(workspaceId, id);
  }

  async rejectsCsv(workspaceId: string, id: string) {
    const row = await this.find(workspaceId, id);
    return toCsv([['row', 'phone', 'reason'], ...row.rejects.map((r) => [r.row, r.phone, r.reason])]);
  }

  // --- Direct API processing ---------------------------------------------

  /** Cleans, de-duplicates and upserts the file's rows in chunks, reporting progress (CNT-02). */
  async process(importId: string) {
    const [row] = await this.db.select().from(imports).where(eq(imports.id, importId)).limit(1);
    if (!row || row.status !== 'processing' || !row.mapping) return;

    try {
      const parsed = await parseSpreadsheet(await this.storage.get(row.fileKey, { public: false }), row.source);
      const mapping = row.mapping;
      const columns = parsed.headers.map((header) => mapping[header] ?? 'skip');
      const suppressed = await this.contactsService.suppressedHashes(row.workspaceId);
      const tagIds = await this.contactsService.ensureTags(row.workspaceId, row.tags);
      const seen = new Set<string>();
      const rejects: ImportReject[] = [];
      const counters = { processed: 0, valid: 0, invalid: 0, duplicates: 0 };
      const reject = (index: number, phone: string, reason: string) => {
        if (rejects.length < MAX_REJECTS) rejects.push({ row: index + 2, phone, reason });
      };

      for (let start = 0; start < parsed.rows.length; start += CHUNK) {
        const batch: Array<{ phoneE164: string; name: string | null; attributes: Record<string, string> }> = [];
        parsed.rows.slice(start, start + CHUNK).forEach((cells, offset) => {
          const index = start + offset;
          let rawPhone = '';
          let name: string | null = null;
          const attributes: Record<string, string> = {};
          columns.forEach((target, column) => {
            const value = (cells[column] ?? '').trim();
            if (!value) return;
            if (target === 'phone') rawPhone = value;
            else if (target === 'name') name = value.slice(0, 120);
            else if (target.startsWith('attr:')) attributes[target.slice(5)] = value.slice(0, 500);
          });

          const phone = normalisePhone(rawPhone, row.defaultCountry);
          if (!phone) {
            counters.invalid++;
            return reject(index, rawPhone, rawPhone ? 'Not a valid phone number' : 'No phone number');
          }
          if (seen.has(phone)) {
            counters.duplicates++;
            return reject(index, rawPhone, 'Repeated in this file');
          }
          seen.add(phone);
          if (suppressed.has(this.contactsService.phoneHash(phone))) {
            counters.invalid++;
            return reject(index, rawPhone, 'Opted out or blocked earlier');
          }
          batch.push({ phoneE164: phone, name, attributes });
        });

        if (batch.length > 0) {
          await this.db.transaction(async (tx) => {
            // Contacts already in the workspace are updated, not duplicated.
            const saved = await tx
              .insert(contacts)
              .values(batch.map((c) => ({ ...c, workspaceId: row.workspaceId, consentSource: row.consentSource, consentAt: new Date() })))
              .onConflictDoUpdate({
                target: [contacts.workspaceId, contacts.phoneE164],
                set: {
                  name: sql`coalesce(excluded.name, ${contacts.name})`,
                  attributes: sql`${contacts.attributes} || excluded.attributes`,
                  consentSource: sql`coalesce(${contacts.consentSource}, excluded.consent_source)`,
                  consentAt: sql`coalesce(${contacts.consentAt}, excluded.consent_at)`,
                },
              })
              .returning({ id: contacts.id });
            await tx.insert(importContacts).values(saved.map((c) => ({ importId, contactId: c.id }))).onConflictDoNothing();
            if (tagIds.length > 0)
              await tx.insert(contactTags).values(saved.flatMap((c) => tagIds.map((tagId) => ({ contactId: c.id, tagId })))).onConflictDoNothing();
          });
          counters.valid += batch.length;
        }
        counters.processed = Math.min(start + CHUNK, parsed.rows.length);
        await this.db.update(imports).set(counters).where(eq(imports.id, importId));
      }

      await this.db.update(imports).set({ ...counters, rejects, status: 'completed' }).where(eq(imports.id, importId));
      if (row.createdBy)
        await this.notifications.notifyUsers(row.workspaceId, [row.createdBy], {
          kind: 'import',
          title: `${counters.valid.toLocaleString('en-IN')} contacts imported`,
          body: `${row.fileName}: ${counters.invalid} invalid, ${counters.duplicates} repeated.`,
          href: '/contacts',
        });
    } catch (error) {
      await this.db
        .update(imports)
        .set({ status: 'failed', error: error instanceof Error ? error.message : 'Import failed' })
        .where(eq(imports.id, importId));
      if (row.createdBy)
        await this.notifications.notifyUsers(row.workspaceId, [row.createdBy], {
          kind: 'import',
          title: 'A contact import failed',
          body: `${row.fileName} could not be imported. Check the file and upload it again.`,
          href: '/contacts/import',
        });
      throw error;
    }
  }
}
