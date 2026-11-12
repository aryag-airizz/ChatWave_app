import type { CommitImportInput, CreateContactInput, SegmentInput, SegmentRules } from '@chatwave/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AudienceCounts, Contact, ContactActivity, ImportJob, ImportUpload, Paged, Segment, Tag } from '@/lib/types';

export interface ContactFilters {
  search?: string;
  tagId?: string;
  status?: string;
  page: number;
}

export function useContacts(filters: ContactFilters) {
  return useQuery({
    queryKey: ['contacts', filters],
    queryFn: () => api<Paged<Contact>>('/contacts', { query: { ...filters, limit: 25 } }),
    placeholderData: (previous) => previous,
  });
}

export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: () => api<Tag[]>('/tags') });
}

/** Custom attribute keys that can fill template variables. */
export function useContactFields() {
  return useQuery({ queryKey: ['contacts', 'fields'], queryFn: () => api<{ attributes: string[] }>('/contacts/fields') });
}

function useInvalidateContacts() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
    void queryClient.invalidateQueries({ queryKey: ['overview'] });
  };
}

export function useCreateContact() {
  const invalidate = useInvalidateContacts();
  return useMutation({ mutationFn: (input: CreateContactInput) => api<Contact>('/contacts', { method: 'POST', body: input }), onSuccess: invalidate });
}

export function useResubscribe() {
  const invalidate = useInvalidateContacts();
  return useMutation({ mutationFn: (id: string) => api<Contact>(`/contacts/${id}/resubscribe`, { method: 'POST' }), onSuccess: invalidate });
}

export function useUploadImport() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set('file', file);
      return api<ImportUpload>('/imports', { method: 'POST', form });
    },
  });
}

export function useCommitImport() {
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CommitImportInput }) => api<ImportJob>(`/imports/${id}/commit`, { method: 'POST', body: input }),
  });
}

/** Polls an import while the worker processes it. */
export function useImport(id: string | null) {
  const invalidate = useInvalidateContacts();
  return useQuery({
    queryKey: ['imports', id],
    queryFn: async () => {
      const job = await api<ImportJob>(`/imports/${id}`);
      if (job.status === 'completed') invalidate();
      return job;
    },
    enabled: !!id,
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 1_000 : false),
  });
}

const segmentsKey = ['segments'] as const;

export function useSegments() {
  return useQuery({ queryKey: segmentsKey, queryFn: () => api<Segment[]>('/segments') });
}

/** Live count of contacts matching rules that are still being edited. */
export function useSegmentPreview(rules: SegmentRules | null) {
  return useQuery({
    queryKey: [...segmentsKey, 'preview', rules],
    queryFn: () => api<AudienceCounts>('/segments/preview', { method: 'POST', body: rules }),
    enabled: !!rules,
    placeholderData: (previous) => previous,
  });
}

export function useSaveSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SegmentInput }) =>
      id ? api<Segment>(`/segments/${id}`, { method: 'PUT', body: input }) : api<Segment>('/segments', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: segmentsKey }),
  });
}

export function useDeleteSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/segments/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: segmentsKey }),
  });
}

export function useContact(id: string) {
  return useQuery({ queryKey: ['contacts', id], queryFn: () => api<Contact>(`/contacts/${id}`) });
}

export function useContactActivity(id: string) {
  return useQuery({ queryKey: ['contacts', id, 'activity'], queryFn: () => api<ContactActivity>(`/contacts/${id}/activity`) });
}

export function useUpdateContact(id: string) {
  const invalidate = useInvalidateContacts();
  return useMutation({
    mutationFn: (input: { name?: string | null; tags?: string[] }) => api<Contact>(`/contacts/${id}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}
