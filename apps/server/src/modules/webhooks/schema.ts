import { boolean, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, instant } from '../../kernel/db/columns';
import { waConnections } from '../connections/schema';
import { workspaces } from '../identity/schema';

/** Raw webhook payloads, stored before any processing (WHK-03) and kept 30 days (WHK-06). */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    connectionId: uuid()
      .notNull()
      .references(() => waConnections.id, { onDelete: 'cascade' }),
    source: text().notNull().default('meta'),
    signatureOk: boolean().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: text().$type<'received' | 'processed' | 'failed'>().notNull().default('received'),
    attempts: integer().notNull().default(0),
    error: text(),
    receivedAt: instant().notNull().defaultNow(),
    processedAt: instant(),
  },
  (t) => [index().on(t.status, t.receivedAt)],
);
