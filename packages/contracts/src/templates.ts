import { z } from 'zod';

export const TEMPLATE_CATEGORIES = ['MARKETING', 'UTILITY'] as const;
export const TEMPLATE_STATUSES = [
  'draft',
  'submitting',
  'pending',
  'approved',
  'rejected',
  'paused',
  'disabled',
] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export const TEMPLATE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'en_US', label: 'English (US)' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'kn', label: 'Kannada' },
] as const;

export const TEMPLATE_LIMITS = {
  name: 512,
  headerText: 60,
  body: 1024,
  footer: 60,
  buttonText: 25,
  buttons: 10,
  urlButtons: 2,
  phoneButtons: 1,
} as const;

const headerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('NONE') }),
  z.object({ type: z.literal('TEXT'), text: z.string() }),
  z.object({ type: z.literal('IMAGE'), mediaAssetId: z.string().nullable() }),
]);

const buttonSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('QUICK_REPLY'), text: z.string() }),
  z.object({ type: z.literal('URL'), text: z.string(), url: z.string() }),
  z.object({ type: z.literal('PHONE_NUMBER'), text: z.string(), phone: z.string() }),
]);

export const templateDraftSchema = z.object({
  connectionId: z.string().uuid(),
  name: z.string(),
  language: z.string().min(2),
  category: z.enum(TEMPLATE_CATEGORIES),
  header: headerSchema,
  body: z.string(),
  footer: z.string().default(''),
  buttons: z.array(buttonSchema).default([]),
  /** Sample value per variable, which Meta requires for review. */
  samples: z.record(z.string(), z.string()).default({}),
});
export type TemplateDraft = z.infer<typeof templateDraftSchema>;
export type TemplateHeader = z.infer<typeof headerSchema>;
export type TemplateButton = z.infer<typeof buttonSchema>;
export type TemplateContent = Pick<TemplateDraft, 'header' | 'body' | 'footer' | 'buttons' | 'samples'>;

export interface TemplateIssue {
  level: 'error' | 'warning';
  field: 'name' | 'header' | 'body' | 'footer' | 'buttons' | 'samples' | 'category';
  message: string;
}

const VARIABLE_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const PROMOTIONAL_RE = /\b(offer|discount|sale|buy now|% off|coupon|deal)\b/i;

/** Converts free text into Meta's template name format as the user types. */
export function toTemplateName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, TEMPLATE_LIMITS.name);
}

/** Variable names in order of first appearance, without duplicates. */
export function extractVariables(text: string): string[] {
  const seen = new Set<string>();
  for (const match of text.matchAll(VARIABLE_RE)) seen.add(match[1]!);
  return [...seen];
}

export function parameterFormat(variables: string[]): 'positional' | 'named' {
  return variables.length > 0 && variables.every((v) => /^\d+$/.test(v)) ? 'positional' : 'named';
}

/** Every variable a send must supply: header first, then body. */
export function templateVariables(content: Pick<TemplateContent, 'header' | 'body'>): string[] {
  const header = content.header.type === 'TEXT' ? extractVariables(content.header.text) : [];
  return [...new Set([...header, ...extractVariables(content.body)])];
}

/** Replaces variables with the given values, leaving unknown ones visible. */
export function renderTemplateText(text: string, values: Record<string, string>): string {
  return text.replace(VARIABLE_RE, (whole, name: string) => values[name] || whole);
}

/**
 * Checks a draft against Meta's template rules (TPL-02, TPL-03). Runs in the
 * browser as the user types and again on the server before submission.
 */
export function validateTemplate(draft: TemplateDraft): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const error = (field: TemplateIssue['field'], message: string) =>
    issues.push({ level: 'error', field, message });

  if (!draft.name) error('name', 'Give the template a name.');
  else if (!/^[a-z0-9_]+$/.test(draft.name))
    error('name', 'Use lowercase letters, digits and underscores only.');

  if (draft.header.type === 'TEXT') {
    const text = draft.header.text.trim();
    if (!text) error('header', 'Add header text or choose no header.');
    if (text.length > TEMPLATE_LIMITS.headerText)
      error('header', `Header text can be up to ${TEMPLATE_LIMITS.headerText} characters.`);
    if (extractVariables(text).length > 1) error('header', 'A header can hold one variable.');
  }
  if (draft.header.type === 'IMAGE' && !draft.header.mediaAssetId)
    error('header', 'Upload or pick an image for the header.');

  const body = draft.body.trim();
  const bodyVars = extractVariables(body);
  if (!body) error('body', 'Write the message body.');
  if (body.length > TEMPLATE_LIMITS.body)
    error('body', `The body can be up to ${TEMPLATE_LIMITS.body} characters.`);
  if (/^\{\{\s*\w+\s*\}\}/.test(body) || /\{\{\s*\w+\s*\}\}$/.test(body))
    error('body', 'The body cannot start or end with a variable. Add some text around it.');

  const numeric = bodyVars.filter((v) => /^\d+$/.test(v));
  if (numeric.length > 0 && numeric.length < bodyVars.length)
    error('body', 'Use either numbered variables ({{1}}) or named ones ({{first_name}}), not both.');
  else if (numeric.length > 0) {
    const sorted = numeric.map(Number).sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1))
      error('body', 'Numbered variables must run {{1}}, {{2}}, {{3}} with no gaps.');
  }

  for (const variable of templateVariables(draft)) {
    if (!draft.samples[variable]?.trim())
      error('samples', `Add a sample value for {{${variable}}}. Meta needs it for review.`);
  }

  if (draft.footer.length > TEMPLATE_LIMITS.footer)
    error('footer', `The footer can be up to ${TEMPLATE_LIMITS.footer} characters.`);
  if (extractVariables(draft.footer).length > 0) error('footer', 'The footer cannot hold variables.');

  if (draft.buttons.length > TEMPLATE_LIMITS.buttons)
    error('buttons', `A template can have up to ${TEMPLATE_LIMITS.buttons} buttons.`);
  if (draft.buttons.filter((b) => b.type === 'URL').length > TEMPLATE_LIMITS.urlButtons)
    error('buttons', `Use up to ${TEMPLATE_LIMITS.urlButtons} website buttons.`);
  if (draft.buttons.filter((b) => b.type === 'PHONE_NUMBER').length > TEMPLATE_LIMITS.phoneButtons)
    error('buttons', 'Use one call button at most.');
  draft.buttons.forEach((button, index) => {
    const label = `Button ${index + 1}`;
    if (!button.text.trim()) error('buttons', `${label} needs a label.`);
    if (button.text.length > TEMPLATE_LIMITS.buttonText)
      error('buttons', `${label}: labels can be up to ${TEMPLATE_LIMITS.buttonText} characters.`);
    if (button.type === 'URL' && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(button.url))
      error('buttons', `${label}: enter a full web address starting with https://.`);
    if (button.type === 'PHONE_NUMBER' && !/^\+[1-9]\d{7,14}$/.test(button.phone.replace(/[\s-]/g, '')))
      error('buttons', `${label}: enter the phone number with its country code, like +91 98470 12345.`);
  });

  if (draft.category === 'UTILITY' && PROMOTIONAL_RE.test(`${draft.body} ${draft.footer}`))
    issues.push({
      level: 'warning',
      field: 'category',
      message:
        'This Utility template uses promotional wording (offer, discount, sale). Meta may reclassify it as Marketing, which costs more per message.',
    });
  if (draft.category === 'MARKETING' && !/stop|opt.?out|unsubscribe/i.test(draft.footer))
    issues.push({
      level: 'warning',
      field: 'footer',
      message: 'Marketing templates should tell people how to opt out, for example “Reply STOP to opt out”.',
    });

  return issues;
}
