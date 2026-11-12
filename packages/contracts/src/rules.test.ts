import { describe, expect, it } from 'vitest';
import { planSendDays } from './campaigns';
import { alertMatches } from './notifications';
import { segmentRulesSchema } from './segments';

describe('planSendDays', () => {
  it('keeps a send within the limit on one day', () => expect(planSendDays(800, 1000)).toEqual([800]));
  it('splits a send over the limit', () => expect(planSendDays(2300, 1000)).toEqual([1000, 1000, 300]));
  it('does not split without a limit', () => expect(planSendDays(50_000, null)).toEqual([50_000]));
  it('handles an empty audience', () => expect(planSendDays(0, 1000)).toEqual([]));
});

describe('alertMatches', () => {
  const event = { text: 'What is the PRICE?', isButton: false, campaignId: 'c1' };
  it('matches any reply', () => expect(alertMatches({ trigger: 'any_reply', match: '', campaignId: null }, event)).toBe(true));
  it('matches keywords without case', () => expect(alertMatches({ trigger: 'keyword', match: 'price', campaignId: null }, event)).toBe(true));
  it('ignores other keywords', () => expect(alertMatches({ trigger: 'keyword', match: 'refund', campaignId: null }, event)).toBe(false));
  it('needs a button tap for button rules', () => expect(alertMatches({ trigger: 'button', match: '', campaignId: null }, event)).toBe(false));
  it('matches replies to one campaign', () => {
    expect(alertMatches({ trigger: 'campaign_reply', match: '', campaignId: 'c1' }, event)).toBe(true);
    expect(alertMatches({ trigger: 'campaign_reply', match: '', campaignId: 'c2' }, event)).toBe(false);
  });
});

describe('segmentRulesSchema', () => {
  it('requires at least one rule', () => expect(segmentRulesSchema.safeParse({ match: 'all', conditions: [] }).success).toBe(false));
  it('accepts a mixed rule set', () =>
    expect(
      segmentRulesSchema.safeParse({
        match: 'any',
        conditions: [
          { field: 'attribute', key: 'city', op: 'equals', value: 'Kochi' },
          { field: 'last_reply', op: 'within_days', days: 30 },
        ],
      }).success,
    ).toBe(true));
});
