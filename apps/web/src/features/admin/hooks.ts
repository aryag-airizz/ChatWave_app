import type { AdminCreateWorkspaceInput, RateCardInput } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AdminWorkspace, DeadLetter, RateCards } from '@/lib/types';

const key = ['admin'] as const;

export const useAdminWorkspaces = () => useQuery({ queryKey: [...key, 'workspaces'], queryFn: () => api<AdminWorkspace[]>('/admin/workspaces') });
export const useDeadLetters = () => useQuery({ queryKey: [...key, 'dead-letters'], queryFn: () => api<DeadLetter[]>('/admin/dead-letters') });
export const useRateCards = () => useQuery({ queryKey: [...key, 'rate-cards'], queryFn: () => api<RateCards>('/admin/rate-cards') });

function useAdminMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: key }) });
}

export const useCreateAdminWorkspace = () => useAdminMutation((input: AdminCreateWorkspaceInput) => api('/admin/workspaces', { method: 'POST', body: input }));
export const useSetSuspended = () =>
  useAdminMutation(({ id, suspended }: { id: string; suspended: boolean }) => api(`/admin/workspaces/${id}/${suspended ? 'suspend' : 'resume'}`, { method: 'POST' }));
export const useReplayDeadLetter = () => useAdminMutation((id: string) => api(`/admin/dead-letters/${id}/replay`, { method: 'POST' }));
export const useCreateRateCard = () => useAdminMutation((input: RateCardInput) => api('/admin/rate-cards', { method: 'POST', body: input }));
export const useDeleteRateCard = () => useAdminMutation((id: string) => api(`/admin/rate-cards/${id}`, { method: 'DELETE' }));
