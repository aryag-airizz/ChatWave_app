import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Invitation, Member } from '@/lib/types';

export const membersKey = ['members'] as const;

/** Workspace members and pending invitations. */
export function useMembers() {
  return useQuery({ queryKey: membersKey, queryFn: () => api<{ members: Member[]; invitations: Invitation[] }>('/members') });
}
