import type { CreateConnectionInput } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Connection, ConnectionDetail } from '@/lib/types';

const key = ['connections'] as const;

export function useConnections() {
  return useQuery({ queryKey: key, queryFn: () => api<Connection[]>('/connections') });
}

export function useConnectionDetail(id: string, enabled: boolean) {
  return useQuery({ queryKey: [...key, id], queryFn: () => api<ConnectionDetail>(`/connections/${id}`), enabled });
}

function useConnectionMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export const useCreateConnection = () =>
  useConnectionMutation((input: CreateConnectionInput) => api<ConnectionDetail>('/connections', { method: 'POST', body: input }));

export const useTestConnection = () => useConnectionMutation((id: string) => api<ConnectionDetail>(`/connections/${id}/test`, { method: 'POST' }));

export const useRotateToken = () =>
  useConnectionMutation(({ id, accessToken }: { id: string; accessToken: string }) =>
    api<ConnectionDetail>(`/connections/${id}/rotate-token`, { method: 'POST', body: { accessToken } }),
  );

export const useDisconnect = () => useConnectionMutation((id: string) => api<void>(`/connections/${id}`, { method: 'DELETE' }));
