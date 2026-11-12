import { z } from 'zod';
import { roleSchema } from './roles';

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Enter a workspace name').max(80),
  timezone: z.string().min(1).default('Asia/Kolkata'),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().min(1).optional(),
  businessAddress: z.string().trim().max(500).nullable().optional(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Z]{15}$/, 'GSTIN is 15 characters: digits and capital letters')
    .nullable()
    .optional(),
});
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  role: roleSchema.exclude(['owner']),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMemberSchema = z.object({ role: roleSchema.exclude(['owner']) });

/** The workspace kill switch: stops all sending until turned off again (CMP-10). */
export const sendingSwitchSchema = z.object({ paused: z.boolean() });
