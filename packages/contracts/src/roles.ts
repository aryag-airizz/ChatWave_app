import { z } from 'zod';

export const ROLES = ['owner', 'admin', 'campaign_manager', 'agent', 'viewer'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  campaign_manager: 'Campaign manager',
  agent: 'Agent',
  viewer: 'Viewer',
};

/** Capabilities from the permission matrix (PRD section 3.2). */
export const CAPABILITIES = [
  'members.manage',
  'connections.manage',
  'content.manage', // media library and templates
  'contacts.manage',
  'contacts.export',
  'campaigns.manage',
  'inbox.reply',
  'reports.view',
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const MATRIX: Record<Capability, readonly Role[]> = {
  'members.manage': ['owner', 'admin'],
  'connections.manage': ['owner', 'admin'],
  'content.manage': ['owner', 'admin', 'campaign_manager'],
  'contacts.manage': ['owner', 'admin', 'campaign_manager'],
  'contacts.export': ['owner', 'admin'],
  'campaigns.manage': ['owner', 'admin', 'campaign_manager'],
  'inbox.reply': ['owner', 'admin', 'campaign_manager', 'agent'],
  'reports.view': ['owner', 'admin', 'campaign_manager', 'viewer'],
};

export function can(role: Role, capability: Capability): boolean {
  return MATRIX[capability].includes(role);
}
