import { date, index, integer, pgTable, text } from 'drizzle-orm/pg-core';
import { id, timestamps } from '../../kernel/db/columns';

/** Meta's price per delivered message, edited by platform admins (ADM-04). Not tenant data. */
export const rateCards = pgTable(
  'rate_cards',
  {
    id: id(),
    country: text().notNull(),
    category: text().notNull(),
    pricePaise: integer().notNull(),
    effectiveFrom: date().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.country, t.category, t.effectiveFrom)],
);
