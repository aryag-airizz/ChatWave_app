import { z } from 'zod';
import { TEMPLATE_CATEGORIES } from './templates';

export const adminCreateWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Enter the business name').max(80),
  ownerEmail: z.string().trim().toLowerCase().email('Enter the owner’s email'),
  timezone: z.string().min(1).default('Asia/Kolkata'),
});
export type AdminCreateWorkspaceInput = z.infer<typeof adminCreateWorkspaceSchema>;

/** One Meta price: paise per delivered message for a country and category, from a date. */
export const rateCardSchema = z.object({
  country: z.string().trim().toUpperCase().length(2, 'Use a two-letter country code').default('IN'),
  category: z.enum(TEMPLATE_CATEGORIES),
  pricePaise: z.number().int().min(0).max(100_000),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date'),
});
export type RateCardInput = z.infer<typeof rateCardSchema>;
