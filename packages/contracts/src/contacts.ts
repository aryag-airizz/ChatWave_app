import { z } from 'zod';

export const CONTACT_STATUSES = ['active', 'opted_out', 'invalid', 'blocked'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const createContactSchema = z.object({
  phone: z.string().trim().min(5, 'Enter a phone number'),
  name: z.string().trim().max(120).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).default([]),
  consentSource: z.string().trim().min(3, 'Say where this contact agreed to hear from you').max(200),
});
export type CreateContactInput = z.infer<typeof createContactSchema>;

/** What each file column becomes. `attr:<key>` stores a custom attribute. */
export const columnTargetSchema = z.union([
  z.enum(['phone', 'name', 'skip']),
  z.string().regex(/^attr:[a-z0-9_]{1,40}$/, 'Attribute keys use lowercase letters, digits and underscores'),
]);

export const commitImportSchema = z.object({
  mapping: z.record(z.string(), columnTargetSchema),
  consentSource: z.string().trim().min(3, 'Say where these contacts agreed to hear from you').max(200),
  consentConfirmed: z.literal(true, {
    error: 'Confirm that these contacts agreed to receive WhatsApp messages from this business.',
  }),
  tags: z.array(z.string().trim().min(1).max(40)).default([]),
  defaultCountry: z.string().length(2).default('IN'),
});
export type CommitImportInput = z.infer<typeof commitImportSchema>;

export const IMPORT_STATUSES = ['uploaded', 'processing', 'completed', 'failed'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** Turns a file column header into an attribute key. */
export function toAttributeKey(header: string): string {
  return (
    header
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field'
  );
}

/** Guesses what a column holds from its header, to pre-fill the mapping. */
export function guessColumnTarget(header: string): string {
  const key = toAttributeKey(header);
  if (/(^|_)(phone|mobile|whatsapp|number|contact_no|msisdn)(_|$)/.test(key)) return 'phone';
  if (/^(name|full_name|first_name|customer_name|contact_name)$/.test(key)) return 'name';
  return `attr:${key}`;
}
