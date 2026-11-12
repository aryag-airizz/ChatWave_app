'use client';

import { CheckCircle2, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useDeadLetters, useReplayDeadLetter } from '@/features/admin/hooks';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export default function DeadLettersPage() {
  const { data, error, isPending, refetch } = useDeadLetters();
  const replay = useReplayDeadLetter();

  return (
    <>
      <PageHeader title="Failed webhooks" description="Events from Meta that could not be processed after five attempts. Replaying is safe: an event that was already applied changes nothing." />
      <Card>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} retry={refetch} />
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nothing has failed" description="Every webhook from Meta was processed. Failed ones are kept here for 30 days." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Received</Th>
                <Th>Workspace</Th>
                <Th>Event</Th>
                <Th>Error</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((event) => (
                <Tr key={event.id}>
                  <Td className="whitespace-nowrap">{formatDateTime(event.receivedAt)}</Td>
                  <Td>
                    {event.workspace}
                    <p className="text-xs text-muted">{event.connection}</p>
                  </Td>
                  <Td className="font-mono text-xs">{event.fields.join(', ') || 'unknown'}</Td>
                  <Td className="max-w-xs truncate text-muted" title={event.error ?? undefined}>
                    {event.error ?? '–'}
                  </Td>
                  <Td className="text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={replay.isPending && replay.variables === event.id}
                      onClick={() => replay.mutate(event.id, { onSuccess: () => toast.success('Event queued again'), onError: (e) => void toast.error(errorMessage(e)) })}
                    >
                      <RotateCw className="size-4" aria-hidden />
                      Replay
                    </Button>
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
