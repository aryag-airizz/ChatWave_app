import type { SendReplyInput } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Conversation, Thread } from '@/lib/types';

const key = ['conversations'] as const;
/** Replies arrive by webhook; polling keeps the inbox current without a socket. */
const POLL_MS = 5_000;

export function useConversations(filters: { state: string; search: string; mine: boolean }) {
  return useQuery({
    queryKey: [...key, filters],
    queryFn: () => api<Conversation[]>('/conversations', { query: { state: filters.state, search: filters.search, mine: filters.mine ? 'true' : undefined } }),
    refetchInterval: POLL_MS,
    placeholderData: (previous) => previous,
  });
}

export function useThread(id: string | null) {
  return useQuery({ queryKey: [...key, 'thread', id], queryFn: () => api<Thread>(`/conversations/${id}/messages`), enabled: !!id, refetchInterval: POLL_MS });
}

function useInboxMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export const useSendReply = (conversationId: string) =>
  useInboxMutation((input: SendReplyInput) => api(`/conversations/${conversationId}/messages`, { method: 'POST', body: input }));

export const useUpdateConversation = (conversationId: string) =>
  useInboxMutation((input: { state?: 'open' | 'resolved'; assigneeId?: string | null }) => api(`/conversations/${conversationId}`, { method: 'PATCH', body: input }));

export const useAddNote = (conversationId: string) =>
  useInboxMutation((text: string) => api(`/conversations/${conversationId}/notes`, { method: 'POST', body: { text } }));

export const useSimulateInbound = () =>
  useInboxMutation((input: { connectionId: string; phone: string; text: string; name?: string }) => api('/conversations/simulate', { method: 'POST', body: input }));
