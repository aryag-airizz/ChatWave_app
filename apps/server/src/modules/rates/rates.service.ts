import { DEFAULT_RATE_CARD_PAISE, GST_RATE, type RateCardInput } from '@chatwave/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { rateCards } from './schema';

const CACHE_MS = 60_000;
const DEFAULT_COUNTRY = 'IN';

/** Meta's current price per message, from the admin-edited rate card with built-in defaults as a fallback. */
@Injectable()
export class RatesService {
  private cache: { at: number; rates: Record<string, number> } | null = null;

  constructor(@Inject(DB) private readonly db: Database) {}

  /** Paise per message by category for India, using the latest price already in effect. */
  async current(): Promise<Record<string, number>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.rates;
    const rows = await this.db.execute<{ category: string; price_paise: number }>(sql`
      select distinct on (category) category, price_paise
      from rate_cards
      where country = ${DEFAULT_COUNTRY} and effective_from <= current_date
      order by category, effective_from desc, created_at desc`);
    const rates = { ...DEFAULT_RATE_CARD_PAISE };
    for (const row of rows.rows) rates[row.category] = row.price_paise;
    this.cache = { at: Date.now(), rates };
    return rates;
  }

  /** Estimated Meta charge including GST, in paise. */
  async estimate(category: string, recipients: number): Promise<number> {
    const rate = (await this.current())[category] ?? 0;
    return Math.round(rate * recipients * (1 + GST_RATE));
  }

  list() {
    return this.db.select().from(rateCards).orderBy(rateCards.country, rateCards.category, desc(rateCards.effectiveFrom));
  }

  async create(input: RateCardInput) {
    const [row] = await this.db.insert(rateCards).values(input).returning();
    this.cache = null;
    return row!;
  }

  async remove(id: string) {
    await this.db.delete(rateCards).where(eq(rateCards.id, id));
    this.cache = null;
  }
}
