import type { TemplateContent, TemplateStatus } from '@chatwave/contracts';
import { jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { waConnections } from '../connections/schema';
import { user, workspaces } from '../identity/schema';

export const templates = pgTable(
  'templates',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    connectionId: uuid()
      .notNull()
      .references(() => waConnections.id, { onDelete: 'cascade' }),
    wabaId: text().notNull(),
    name: text().notNull(),
    language: text().notNull(),
    category: text().notNull(),
    parameterFormat: text().notNull().default('named'),
    content: jsonb().$type<TemplateContent>().notNull(),
    metaTemplateId: text(),
    status: text().$type<TemplateStatus>().notNull().default('draft'),
    rejectionReason: text(),
    quality: text(),
    createdBy: text().references(() => user.id, { onDelete: 'set null' }),
    submittedAt: instant(),
    ...timestamps,
  },
  (t) => [unique().on(t.wabaId, t.name, t.language)],
);
