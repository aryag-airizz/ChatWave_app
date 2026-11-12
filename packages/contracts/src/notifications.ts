import { z } from 'zod';

export const ALERT_TRIGGERS = ['any_reply', 'keyword', 'button', 'campaign_reply'] as const;
export type AlertTrigger = (typeof ALERT_TRIGGERS)[number];

export const ALERT_TRIGGER_LABELS: Record<AlertTrigger, string> = {
  any_reply: 'Any reply',
  keyword: 'A reply containing a word',
  button: 'A button tap',
  campaign_reply: 'A reply to one campaign',
};

/** Who to tell, in the app, when a contact replies (INB-05). */
export const alertRuleSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the rule a name').max(80),
    trigger: z.enum(ALERT_TRIGGERS),
    /** The word to look for (keyword) or the button label (button). */
    match: z.string().trim().max(80).default(''),
    campaignId: z.string().uuid().nullable().default(null),
    recipientIds: z.array(z.string().min(1)).min(1, 'Choose at least one teammate'),
    /** One alert per contact within this many minutes. */
    throttleMinutes: z.number().int().min(0).max(1440).default(30),
    enabled: z.boolean().default(true),
  })
  .superRefine((rule, ctx) => {
    if (rule.trigger === 'keyword' && !rule.match)
      ctx.addIssue({ code: 'custom', path: ['match'], message: 'Enter the word to look for.' });
    if (rule.trigger === 'campaign_reply' && !rule.campaignId)
      ctx.addIssue({ code: 'custom', path: ['campaignId'], message: 'Choose a campaign.' });
  });
export type AlertRuleInput = z.infer<typeof alertRuleSchema>;

export interface InboundEvent {
  text: string;
  isButton: boolean;
  campaignId: string | null;
}

/** Whether an inbound message sets off an alert rule. */
export function alertMatches(rule: Pick<AlertRuleInput, 'trigger' | 'match' | 'campaignId'>, event: InboundEvent): boolean {
  const needle = rule.match.toLowerCase();
  switch (rule.trigger) {
    case 'any_reply':
      return true;
    case 'keyword':
      return needle !== '' && event.text.toLowerCase().includes(needle);
    case 'button':
      return event.isButton && (needle === '' || event.text.toLowerCase() === needle);
    case 'campaign_reply':
      return rule.campaignId !== null && rule.campaignId === event.campaignId;
  }
}
