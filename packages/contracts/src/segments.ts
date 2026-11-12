import { z } from 'zod';
import { CONTACT_STATUSES } from './contacts';

export const segmentConditionSchema = z.discriminatedUnion('field', [
  z.object({ field: z.literal('tag'), op: z.enum(['has', 'has_not']), tagId: z.string().uuid('Choose a tag') }),
  z.object({ field: z.literal('status'), op: z.enum(['is', 'is_not']), value: z.enum(CONTACT_STATUSES) }),
  z.object({
    field: z.literal('attribute'),
    key: z.string().regex(/^[a-z0-9_]{1,40}$/, 'Choose a field'),
    op: z.enum(['equals', 'contains', 'is_set', 'is_not_set']),
    value: z.string().max(200).default(''),
  }),
  z.object({ field: z.literal('last_reply'), op: z.enum(['within_days', 'not_within_days']), days: z.number().int().min(1).max(365) }),
  z.object({ field: z.literal('campaign'), op: z.enum(['in', 'not_in']), campaignId: z.string().uuid('Choose a campaign') }),
]);
export type SegmentCondition = z.infer<typeof segmentConditionSchema>;

export const segmentRulesSchema = z.object({
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(segmentConditionSchema).min(1, 'Add at least one rule').max(10),
});
export type SegmentRules = z.infer<typeof segmentRulesSchema>;

export const segmentSchema = z.object({
  name: z.string().trim().min(2, 'Give the segment a name').max(80),
  rules: segmentRulesSchema,
});
export type SegmentInput = z.infer<typeof segmentSchema>;
