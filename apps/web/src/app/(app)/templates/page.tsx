'use client';

import { Copy, MessageSquareText, Plus, RefreshCw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/ui/badge';
import { Button, buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useConnections } from '@/features/connections/hooks';
import { useDeleteTemplate, useDuplicateTemplate, useSyncTemplates, useTemplates } from '@/features/templates/hooks';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'approved', label: 'Approved' },
  { value: 'pending', label: 'In review' },
  { value: 'draft', label: 'Drafts' },
  { value: 'rejected', label: 'Rejected' },
] as const;

export default function TemplatesPage() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]['value']>('');
  const { data, error, isPending, refetch } = useTemplates({ status: status || undefined });
  const connections = useConnections();
  const duplicate = useDuplicateTemplate();
  const remove = useDeleteTemplate();
  const sync = useSyncTemplates();
  const notify = { onError: (e: unknown) => toast.error(errorMessage(e)) };
  const hasNumber = (connections.data?.length ?? 0) > 0;

  const syncAll = async () => {
    for (const connection of connections.data ?? []) await sync.mutateAsync(connection.id).catch((e) => toast.error(errorMessage(e)));
    toast.success('Syncing with Meta. Statuses update in a few seconds.');
    setTimeout(() => void refetch(), 2_500);
  };

  return (
    <>
      <PageHeader
        title="Templates"
        description="Messages Meta has approved for starting conversations. Draft one here, submit it, and use it once it is approved."
        actions={
          hasNumber && (
            <>
              <Button variant="secondary" onClick={syncAll} loading={sync.isPending}>
                <RefreshCw className="size-4" aria-hidden />
                Sync with Meta
              </Button>
              <Link href="/templates/new" className={buttonClass()}>
                <Plus className="size-4" aria-hidden />
                New template
              </Link>
            </>
          )
        }
      />
      <Segmented label="Filter by status" value={status} onChange={setStatus} options={FILTERS} className="mb-4 max-w-full overflow-x-auto" />
      <Card>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} retry={refetch} />
          </div>
        ) : data.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title={status ? 'No templates with this status' : 'No templates yet'}
            description={
              hasNumber
                ? 'Write your first message template. Meta usually reviews it within minutes.'
                : 'Connect a WhatsApp number first. Templates belong to the WhatsApp account behind each number.'
            }
            action={
              <Link href={hasNumber ? '/templates/new' : '/settings/whatsapp'} className={buttonClass()}>
                {hasNumber ? 'New template' : 'Connect a number'}
              </Link>
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Category</Th>
                <Th>Number</Th>
                <Th>Status</Th>
                <Th>Updated</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((template) => (
                <Tr key={template.id}>
                  <Td>
                    <Link href={`/templates/${template.id}`} className="font-medium hover:text-primary hover:underline">
                      {template.name}
                    </Link>
                    <p className="max-w-xs truncate text-xs text-muted">
                      {template.language} · {template.content.header.type === 'IMAGE' ? 'Image · ' : ''}
                      {template.content.body}
                    </p>
                  </Td>
                  <Td className="text-muted capitalize">{template.category.toLowerCase()}</Td>
                  <Td className="text-muted">{template.connectionLabel}</Td>
                  <Td>
                    <StatusBadge status={template.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{formatDate(template.updatedAt)}</Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Duplicate ${template.name}`} title="Duplicate" onClick={() => duplicate.mutate(template.id, { ...notify, onSuccess: () => toast.success('Template duplicated as a draft') })}>
                        <Copy className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${template.name}`}
                        title="Delete"
                        onClick={() => window.confirm(`Delete “${template.name}”? This also removes it from your WhatsApp account.`) && remove.mutate(template.id, { ...notify, onSuccess: () => toast.success('Template deleted') })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
