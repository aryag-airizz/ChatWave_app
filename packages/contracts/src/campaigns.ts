import { z } from 'zod';
import { phaseSchema, sendWindowSchema } from './schedule';

export const CAMPAIGN_STATUSES = ['draft', 'scheduled', 'running', 'paused', 'completed', 'cancelled'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Where a template variable gets its value: a contact field or fixed text. */
export const variableSourceSchema = z.object({
  source: z.enum(['field', 'static']),
  /** `name`, `phone` or `attr:<key>` for fields; the literal text for static values. */
  value: z.string(),
  fallback: z.string().default(''),
});
export type VariableSource = z.infer<typeof variableSourceSchema>;

export const campaignMessageSchema = z.object({
  templateId: z.string().uuid(),
  /** Header image for this send; defaults to the template's own image. */
  mediaAssetId: z.string().uuid().nullable().default(null),
  variableMap: z.record(z.string(), variableSourceSchema).default({}),
});
export type CampaignMessage = z.infer<typeof campaignMessageSchema>;

export const audienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('tags'), tagIds: z.array(z.string().uuid()).min(1, 'Pick at least one tag') }),
  z.object({ kind: z.literal('import'), importId: z.string().uuid() }),
  z.object({ kind: z.literal('segment'), segmentId: z.string().uuid('Pick a segment') }),
]);
export type Audience = z.infer<typeof audienceSchema>;

export const campaignRulesSchema = z.object({
  /** Stop the rest of the sequence for a contact who replies (CMP-05). */
  stopOnReply: z.boolean().default(true),
  /** Marketing messages one contact may receive per day on this number (CMP-17). */
  perContactDailyCap: z.number().int().min(1).max(10).default(1),
});
export type CampaignRules = z.infer<typeof campaignRulesSchema>;

export const campaignSettingsSchema = z.object({
  timezone: z.string().default('Asia/Kolkata'),
  sendWindow: sendWindowSchema.default({ start: '08:00', end: '20:30' }),
  audience: audienceSchema.nullable().default(null),
  messages: z.array(campaignMessageSchema).default([]),
  phases: z.array(phaseSchema).default([]),
  rules: campaignRulesSchema.default({ stopOnReply: true, perContactDailyCap: 1 }),
});
export type CampaignSettings = z.infer<typeof campaignSettingsSchema>;

export const createCampaignSchema = z.object({
  name: z.string().trim().min(2, 'Give the campaign a name').max(120),
  connectionId: z.string().uuid('Pick a WhatsApp number'),
  timezone: z.string().default('Asia/Kolkata'),
  sendWindow: sendWindowSchema.default({ start: '08:00', end: '20:30' }),
});
export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

/** The wizard saves each step as it goes, so every field is optional (CMP-14). */
export const updateCampaignSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  connectionId: z.string().uuid().optional(),
  timezone: z.string().optional(),
  sendWindow: sendWindowSchema.optional(),
  audience: audienceSchema.nullable().optional(),
  messages: z.array(campaignMessageSchema).optional(),
  phases: z.array(phaseSchema).optional(),
  rules: campaignRulesSchema.optional(),
});
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const testSendSchema = z.object({
  phones: z.array(z.string().trim().min(1)).min(1, 'Add at least one number').max(10, 'A test goes to 10 numbers at most'),
});

/** Changes to a send that has not started yet (CMP-15). */
export const updateStepSchema = z.object({
  scheduledAt: z.string().datetime().optional(),
  templateId: z.string().uuid().optional(),
  cancel: z.literal(true).optional(),
});
export type UpdateStepInput = z.infer<typeof updateStepSchema>;

/**
 * Splits a send across days when it has more recipients than the number's
 * messaging limit allows in 24 hours (CMP-08). Returns recipients per day.
 */
export function planSendDays(recipients: number, dailyLimit: number | null): number[] {
  if (recipients <= 0) return [];
  if (!dailyLimit || dailyLimit <= 0 || recipients <= dailyLimit) return [recipients];
  const days: number[] = [];
  for (let left = recipients; left > 0; left -= dailyLimit) days.push(Math.min(left, dailyLimit));
  return days;
}

/** Meta's messaging limit tiers: unique contacts a business can start conversations with in 24 hours. */
export const MESSAGING_LIMIT_TIERS: Record<string, number | null> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1_000,
  TIER_2K: 2_000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: null,
};

export interface ContactFields {
  name: string | null;
  phone: string;
  attributes: Record<string, unknown>;
}

/** Resolves one template variable for a contact, falling back when the field is empty. */
export function resolveVariable(source: VariableSource | undefined, contact: ContactFields): string {
  if (!source) return '';
  if (source.source === 'static') return source.value || source.fallback;
  let value: unknown;
  if (source.value === 'name') value = contact.name;
  else if (source.value === 'phone') value = contact.phone;
  else if (source.value.startsWith('attr:')) value = contact.attributes[source.value.slice(5)];
  const text = value == null ? '' : String(value).trim();
  return text || source.fallback;
}

/**
 * Illustrative Meta prices for India, in paise per delivered message, before GST.
 * Used until a platform admin enters current rates in the admin console.
 */
export const DEFAULT_RATE_CARD_PAISE: Record<string, number> = { MARKETING: 86, UTILITY: 12 };
export const GST_RATE = 0.18;
