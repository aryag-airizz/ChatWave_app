import { describe, expect, it } from 'vitest';
import { extractVariables, toTemplateName, validateTemplate, type TemplateDraft } from './templates';

const draft = (over: Partial<TemplateDraft> = {}): TemplateDraft => ({
  connectionId: '00000000-0000-0000-0000-000000000000',
  name: 'event_invite',
  language: 'en',
  category: 'MARKETING',
  header: { type: 'NONE' },
  body: 'Hi {{first_name}}, you are invited to our event.',
  footer: 'Reply STOP to opt out',
  buttons: [],
  samples: { first_name: 'Anil' },
  ...over,
});
const errors = (d: TemplateDraft) => validateTemplate(d).filter((i) => i.level === 'error');

describe('template rules', () => {
  it('accepts a valid draft', () => expect(errors(draft())).toEqual([]));
  it('formats names', () => expect(toTemplateName('Event Invite 2026!')).toBe('event_invite_2026_'));
  it('finds variables once each', () => expect(extractVariables('{{1}} and {{2}} and {{1}}')).toEqual(['1', '2']));
  it('rejects a body ending with a variable', () =>
    expect(errors(draft({ body: 'Hello {{first_name}}' }))).toHaveLength(1));
  it('rejects gaps in numbered variables', () =>
    expect(errors(draft({ body: 'Hi {{1}}, see {{3}} soon.', samples: { '1': 'a', '3': 'b' } }))).toHaveLength(1));
  it('requires samples', () => expect(errors(draft({ samples: {} }))[0]?.field).toBe('samples'));
  it('requires an image for image headers', () =>
    expect(errors(draft({ header: { type: 'IMAGE', mediaAssetId: null } }))[0]?.field).toBe('header'));
  it('warns on promotional utility wording', () =>
    expect(validateTemplate(draft({ category: 'UTILITY', body: 'Big discount for {{first_name}} today.' })).some((i) => i.field === 'category')).toBe(true));
});
