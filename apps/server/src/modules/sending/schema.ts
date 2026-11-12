import type { MessageStatus } from '@chatwave/contracts';
import { index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { campaigns, campaignSteps } from '../campaigns/schema';
import { waConnections } from '../connections/schema';
import { contacts } from '../contacts/schema';
import { user, workspaces } from '../identity/schema';
import { mediaAssets } from '../media/schema';
import { templates } from '../templates/schema';

/** Every WhatsApp message, in both directions. */
export const messages = pgTable(
  'messages',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    connectionId: uuid()
      .notNull()
      .references(() => waConnections.id, { onDelete: 'cascade' }),
    contactId: uuid()
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    campaignId: uuid().references(() => campaigns.id, { onDelete: 'set null' }),
    campaignStepId: uuid().references(() => campaignSteps.id, { onDelete: 'set null' }),
    direction: text().$type<'out' | 'in'>().notNull(),
    type: text().$type<'template' | 'text' | 'image' | 'button' | 'other' | 'note'>().notNull(),
    templateId: uuid().references(() => templates.id, { onDelete: 'set null' }),
    mediaAssetId: uuid().references(() => mediaAssets.id, { onDelete: 'set null' }),
    /** Rendered text shown in the timeline. */
    text: text(),
    /** Template variable values for outbound sends; button payload for inbound taps. */
    payload: jsonb().$type<Record<string, unknown>>(),
    wamid: text().unique(),
    category: text(),
    status: text().$type<MessageStatus | 'received' | 'note'>().notNull(),
  /** Earliest time a queued message may send: set when a send is spread over days or deferred by the daily cap. */
  notBefore: instant(),
    errorCode: integer(),
    errorMessage: text(),
    costPaiseEst: integer(),
    sentBy: text().references(() => user.id, { onDelete: 'set null' }),
    sentAt: instant(),
    deliveredAt: instant(),
    readAt: instant(),
    ...timestamps,
  },
  (t) => [
    // Exactly-once intent: one message per campaign step and contact (SND-01).
    unique().on(t.campaignStepId, t.contactId),
    index().on(t.workspaceId, t.contactId, t.createdAt),
    index().on(t.campaignId, t.status),
    index().on(t.campaignStepId, t.status),
  ],
);
