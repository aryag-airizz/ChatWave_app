import type { CampaignSettings, CampaignStatus, VariableSource } from '@chatwave/contracts';
import { index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { waConnections } from '../connections/schema';
import { contacts } from '../contacts/schema';
import { user, workspaces } from '../identity/schema';
import { mediaAssets } from '../media/schema';
import { templates } from '../templates/schema';

export const campaigns = pgTable('campaigns', {
  id: id(),
  workspaceId: uuid()
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  connectionId: uuid()
    .notNull()
    .references(() => waConnections.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  type: text().$type<'broadcast' | 'journey'>().notNull().default('broadcast'),
  status: text().$type<CampaignStatus>().notNull().default('draft'),
  /** Wizard state: audience, messages, frequency phases and rules. */
  settings: jsonb().$type<CampaignSettings>().notNull(),
  launchedAt: instant(),
  completedAt: instant(),
  createdBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

/** One dated send, expanded from the campaign's frequency phases at launch. */
export const campaignSteps = pgTable(
  'campaign_steps',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    templateId: uuid()
      .notNull()
      .references(() => templates.id),
    mediaAssetId: uuid().references(() => mediaAssets.id),
    variableMap: jsonb().$type<Record<string, VariableSource>>().notNull().default({}),
    scheduledAt: instant().notNull(),
    status: text().$type<'scheduled' | 'sending' | 'completed' | 'cancelled' | 'stopped'>().notNull().default('scheduled'),
    stoppedReason: text(),
    recipients: integer().notNull().default(0),
    startedAt: instant(),
    completedAt: instant(),
    ...timestamps,
  },
  (t) => [index().on(t.status, t.scheduledAt), index().on(t.campaignId, t.position)],
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    contactId: uuid()
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    status: text().$type<'active' | 'stopped'>().notNull().default('active'),
    stoppedReason: text(),
    ...timestamps,
  },
  (t) => [unique().on(t.campaignId, t.contactId), index().on(t.contactId)],
);
