import { z } from 'zod';

export const sendReplySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().trim().min(1, 'Write a message').max(4096) }),
  z.object({
    type: z.literal('image'),
    mediaAssetId: z.string().uuid(),
    caption: z.string().trim().max(1024).default(''),
  }),
  z.object({
    type: z.literal('template'),
    templateId: z.string().uuid(),
    mediaAssetId: z.string().uuid().nullable().default(null),
    variables: z.record(z.string(), z.string()).default({}),
  }),
]);
export type SendReplyInput = z.infer<typeof sendReplySchema>;

/** An internal note on a conversation, never sent to the contact (INB-04). */
export const noteSchema = z.object({ text: z.string().trim().min(1, 'Write a note').max(2000) });

export const updateConversationSchema = z.object({
  state: z.enum(['open', 'resolved']).optional(),
  assigneeId: z.string().nullable().optional(),
});

/** Quick send: one approved template to a short pasted list, without a campaign (SND-09). */
export const quickSendSchema = z.object({
  templateId: z.string().uuid('Pick a template'),
  mediaAssetId: z.string().uuid().nullable().default(null),
  phones: z.array(z.string().trim().min(1)).min(1, 'Add at least one number').max(100, 'Quick send takes up to 100 numbers'),
  variables: z.record(z.string(), z.string()).default({}),
  consentConfirmed: z.literal(true, { error: 'Confirm these people agreed to receive WhatsApp messages.' }),
});
export type QuickSendInput = z.infer<typeof quickSendSchema>;

export const MESSAGE_STATUSES = ['queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Free-form replies are allowed for 24 hours after the contact's last message. */
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
