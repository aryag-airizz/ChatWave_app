import type { ContactStatus, ImportStatus, SegmentRules } from '@chatwave/contracts';
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { user, workspaces } from '../identity/schema';

export interface ImportReject {
  row: number;
  phone: string;
  reason: string;
}

export const imports = pgTable('imports', {
  id: id(),
  workspaceId: uuid()
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  fileName: text().notNull(),
  fileKey: text().notNull(),
  source: text().$type<'csv' | 'xlsx'>().notNull(),
  headers: jsonb().$type<string[]>().notNull(),
  mapping: jsonb().$type<Record<string, string>>(),
  consentSource: text(),
  tags: jsonb().$type<string[]>().notNull().default([]),
  defaultCountry: text().notNull().default('IN'),
  status: text().$type<ImportStatus>().notNull().default('uploaded'),
  total: integer().notNull().default(0),
  processed: integer().notNull().default(0),
  valid: integer().notNull().default(0),
  invalid: integer().notNull().default(0),
  duplicates: integer().notNull().default(0),
  /** Rejected rows, capped; downloadable as a file (CNT-02). */
  rejects: jsonb().$type<ImportReject[]>().notNull().default([]),
  error: text(),
  createdBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const contacts = pgTable(
  'contacts',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    phoneE164: text().notNull(),
    name: text(),
    attributes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    consentSource: text(),
    consentAt: instant(),
    status: text().$type<ContactStatus>().notNull().default('active'),
    marketingOptOut: boolean().notNull().default(false),
    lastInboundAt: instant(),
    ...timestamps,
  },
  (t) => [unique().on(t.workspaceId, t.phoneE164), index().on(t.workspaceId, t.createdAt)],
);

export const tags = pgTable(
  'tags',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.workspaceId, t.name)],
);

export const contactTags = pgTable(
  'contact_tags',
  {
    contactId: uuid()
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.tagId] }), index().on(t.tagId)],
);

/** A saved audience defined by rules, evaluated when it is used (CNT-05). */
export const segments = pgTable(
  'segments',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    rules: jsonb().$type<SegmentRules>().notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.workspaceId, t.name)],
);

/** Contacts that arrived in an import, so a campaign can target one uploaded list. */
export const importContacts = pgTable(
  'import_contacts',
  {
    importId: uuid()
      .notNull()
      .references(() => imports.id, { onDelete: 'cascade' }),
    contactId: uuid()
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.importId, t.contactId] })],
);

/** Opt-outs and invalid numbers. The hash survives contact erasure so numbers are not re-imported. */
export const suppressions = pgTable(
  'suppressions',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    phoneHash: text().notNull(),
    reason: text().$type<'opt_out' | 'invalid' | 'blocked'>().notNull(),
    source: text().notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.workspaceId, t.phoneHash)],
);
