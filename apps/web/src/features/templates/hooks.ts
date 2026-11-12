import type { QuickSendInput, TemplateDraft } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Template } from '@/lib/types';

const key = ['templates'] as const;
const IN_FLIGHT = new Set(['submitting', 'pending']);

export function useTemplates(filters: { status?: string; connectionId?: string } = {}) {
  return useQuery({
    queryKey: [...key, filters],
    queryFn: () => api<Template[]>('/templates', { query: filters }),
    // Meta reviews take seconds to hours: keep watching while something is in review.
    refetchInterval: (query) => (query.state.data?.some((t) => IN_FLIGHT.has(t.status)) ? 4_000 : false),
  });
}

export function useTemplate(id: string) {
  return useQuery({
    queryKey: [...key, id],
    queryFn: () => api<Template>(`/templates/${id}`),
    refetchInterval: (query) => (query.state.data && IN_FLIGHT.has(query.state.data.status) ? 3_000 : false),
  });
}

function useTemplateMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: key }) });
}

export const useSaveTemplate = () =>
  useTemplateMutation(({ id, draft }: { id?: string; draft: TemplateDraft }) =>
    id ? api<Template>(`/templates/${id}`, { method: 'PATCH', body: draft }) : api<Template>('/templates', { method: 'POST', body: draft }),
  );
export const useSubmitTemplate = () => useTemplateMutation((id: string) => api<Template>(`/templates/${id}/submit`, { method: 'POST' }));
export const useDuplicateTemplate = () => useTemplateMutation((id: string) => api<Template>(`/templates/${id}/duplicate`, { method: 'POST' }));
export const useDeleteTemplate = () => useTemplateMutation((id: string) => api<void>(`/templates/${id}`, { method: 'DELETE' }));
export const useSyncTemplates = () => useTemplateMutation((connectionId: string) => api<void>('/templates/sync', { method: 'POST', body: { connectionId } }));

export const useQuickSend = () =>
  useMutation({
    mutationFn: (input: QuickSendInput) =>
      api<{ queued: number; rejected: Array<{ phone: string; reason: string }> }>('/quick-send', { method: 'POST', body: input }),
  });
