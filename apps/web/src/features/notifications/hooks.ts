import type { AlertRuleInput } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AlertRule, Notice } from '@/lib/types';

const noticesKey = ['notifications'] as const;
const rulesKey = ['alert-rules'] as const;

export function useNotifications() {
  return useQuery({ queryKey: noticesKey, queryFn: () => api<{ items: Notice[]; unread: number }>('/notifications'), refetchInterval: 15_000 });
}

export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/notifications/read', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: noticesKey }),
  });
}

export function useAlertRules() {
  return useQuery({ queryKey: rulesKey, queryFn: () => api<AlertRule[]>('/alert-rules') });
}

export function useSaveAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AlertRuleInput }) =>
      id ? api<AlertRule>(`/alert-rules/${id}`, { method: 'PUT', body: input }) : api<AlertRule>('/alert-rules', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rulesKey }),
  });
}

export function useDeleteAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/alert-rules/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rulesKey }),
  });
}
