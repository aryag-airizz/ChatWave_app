import type { AlertTrigger } from '@chatwave/contracts';
import { boolean, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { contacts } from '../contacts/schema';
import { user, workspaces } from '../identity/schema';

/** In-app notices, one row per recipient so each person has their own read state. */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    title: text().notNull(),
    body: text(),
    /** Where in the app the notice leads. */
    href: text(),
    readAt: instant(),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.userId, t.createdAt)],
);

export const alertRules = pgTable('alert_rules', {
  id: id(),
  workspaceId: uuid()
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  trigger: text().$type<AlertTrigger>().notNull(),
  match: text().notNull().default(''),
  campaignId: uuid(),
  recipientIds: jsonb().$type<string[]>().notNull(),
  throttleMinutes: integer().notNull().default(30),
  enabled: boolean().notNull().default(true),
  ...timestamps,
});

/** When a rule last alerted about a contact, for the per-contact throttle. */
export const alertDeliveries = pgTable(
  'alert_deliveries',
  {
    id: id(),
    ruleId: uuid()
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    contactId: uuid()
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    createdAt: instant().notNull().defaultNow(),
  },
  (t) => [index().on(t.ruleId, t.contactId, t.createdAt)],
);
