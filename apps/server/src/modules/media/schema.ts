import { index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, instant, timestamps } from '../../kernel/db/columns';
import { waConnections } from '../connections/schema';
import { workspaces } from '../identity/schema';

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: text().notNull().default('image'),
    name: text().notNull(),
    mime: text().notNull(),
    bytes: integer().notNull(),
    width: integer(),
    height: integer(),
    sha256: text().notNull(),
    /** Optimised copy served to WhatsApp and the app. */
    storageKey: text().notNull(),
    thumbKey: text().notNull(),
    originalKey: text().notNull(),
    tags: jsonb().$type<string[]>().notNull().default([]),
    deletedAt: instant(),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.sha256)],
);

/** Cache of Meta handles per asset and number: template sample handles and media IDs. */
export const mediaMetaRefs = pgTable(
  'media_meta_refs',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    mediaAssetId: uuid()
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'cascade' }),
    connectionId: uuid()
      .notNull()
      .references(() => waConnections.id, { onDelete: 'cascade' }),
    refType: text().$type<'header_handle' | 'media_id'>().notNull(),
    value: text().notNull(),
    expiresAt: instant(),
    ...timestamps,
  },
  (t) => [unique().on(t.mediaAssetId, t.connectionId, t.refType)],
);
