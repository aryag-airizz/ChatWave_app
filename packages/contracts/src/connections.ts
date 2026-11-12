import { z } from 'zod';

const metaId = (label: string) =>
  z.string().trim().regex(/^\d{5,25}$/, `${label} is a number, usually 15–16 digits`);

export const createConnectionSchema = z.object({
  label: z.string().trim().min(1, 'Give this number a label').max(60),
  wabaId: metaId('WABA ID'),
  phoneNumberId: metaId('Phone number ID'),
  metaAppId: metaId('App ID'),
  appSecret: z.string().trim().min(16, 'App secret looks too short'),
  accessToken: z.string().trim().min(20, 'Access token looks too short'),
});
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

export const rotateTokenSchema = z.object({
  accessToken: z.string().trim().min(20, 'Access token looks too short'),
});

export const CONNECTION_STATUSES = ['pending', 'active', 'paused', 'disconnected'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export interface ConnectionCheck {
  key: 'token' | 'phone' | 'waba' | 'webhook';
  label: string;
  ok: boolean;
  detail: string;
  /** How to fix it when the check fails. */
  fix?: string;
}
