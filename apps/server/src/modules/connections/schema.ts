import type { ConnectionCheck } from '@chatwave/contracts';
import { integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { workspaces } from '../identity/schema';

export const waConnections = pgTable('wa_connections', {
  id: id(),
  workspaceId: uuid()
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  label: text().notNull(),
  mode: text().notNull().default('manual'),
  metaAppId: text().notNull(),
  wabaId: text().notNull(),
  phoneNumberId: text().notNull().unique(),
  displayPhone: text(),
  verifiedName: text(),
  nameStatus: text(),
  qualityRating: text(),
  /** Unique contacts this number may start conversations with in 24 hours; null means no limit known. */
  messagingLimit: integer(),
  tokenCiphertext: text().notNull(),
  tokenLast4: text().notNull(),
  appSecretCiphertext: text().notNull(),
  webhookPathId: text().notNull().unique(),
  verifyTokenCiphertext: text().notNull(),
  webhookVerifiedAt: instant(),
  lastWebhookAt: instant(),
  lastCheckedAt: instant(),
  checks: jsonb().$type<ConnectionCheck[]>(),
  status: text().notNull().default('pending'),
  ...timestamps,
});
