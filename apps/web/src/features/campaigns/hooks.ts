import type { CreateCampaignInput, UpdateCampaignInput, UpdateStepInput } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Campaign, CampaignDetail, CampaignListItem, CampaignPreview } from '@/lib/types';

const key = ['campaigns'] as const;
const LIVE = new Set(['running', 'scheduled']);

export function useCampaigns() {
  return useQuery({
    queryKey: key,
    queryFn: () => api<CampaignListItem[]>('/campaigns'),
    refetchInterval: (query) => (query.state.data?.some((c) => LIVE.has(c.status)) ? 5_000 : false),
  });
}

export function useCampaign(id: string) {
  return useQuery({
    queryKey: [...key, id],
    queryFn: () => api<CampaignDetail>(`/campaigns/${id}`),
    refetchInterval: (query) => (query.state.data && LIVE.has(query.state.data.status) ? 4_000 : false),
  });
}

/** The pre-launch review: audience counts, dated sends, cost and blocking issues. */
export function useCampaignPreview(id: string) {
  return useQuery({ queryKey: [...key, id, 'preview'], queryFn: () => api<CampaignPreview>(`/campaigns/${id}/preview`, { method: 'POST' }), staleTime: 0, gcTime: 0 });
}

function useCampaignMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export const useCreateCampaign = () => useCampaignMutation((input: CreateCampaignInput) => api<Campaign>('/campaigns', { method: 'POST', body: input }));
export const useUpdateCampaign = (id: string) => useCampaignMutation((input: UpdateCampaignInput) => api<Campaign>(`/campaigns/${id}`, { method: 'PATCH', body: input }));
export const useDeleteCampaign = () => useCampaignMutation((id: string) => api<void>(`/campaigns/${id}`, { method: 'DELETE' }));
export const useUpdateStep = (id: string) =>
  useCampaignMutation(({ stepId, input }: { stepId: string; input: UpdateStepInput }) =>
    api<CampaignDetail>(`/campaigns/${id}/steps/${stepId}`, { method: 'PATCH', body: input }),
  );

export const useTestSend = (id: string) =>
  useMutation({
    mutationFn: (phones: string[]) =>
      api<{ queued: number; rejected: Array<{ phone: string; reason: string }> }>(`/campaigns/${id}/test-send`, { method: 'POST', body: { phones } }),
  });

export const useCampaignAction = (id: string) =>
  useCampaignMutation((action: 'launch' | 'pause' | 'resume' | 'cancel') => api<CampaignDetail>(`/campaigns/${id}/${action}`, { method: 'POST' }));
