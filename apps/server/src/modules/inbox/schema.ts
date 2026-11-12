import { index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { campaigns } from '../campaigns/schema';
import { waConnections } from '../connections/schema';
import { contacts } from '../contacts/schema';
import { user, workspaces } from '../identity/schema';

/** One conversation per contact per number. */
export const conversations = pgTable(
  'conversations',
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
    assigneeId: text().references(() => user.id, { onDelete: 'set null' }),
    state: text().$type<'open' | 'resolved'>().notNull().default('open'),
    unreadCount: integer().notNull().default(0),
    /** End of the 24-hour customer service window. */
    windowExpiresAt: instant(),
    lastMessageAt: instant().notNull().defaultNow(),
    lastMessagePreview: text(),
    lastMessageDirection: text().$type<'out' | 'in'>(),
    sourceCampaignId: uuid().references(() => campaigns.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [unique().on(t.connectionId, t.contactId), index().on(t.workspaceId, t.lastMessageAt)],
);
