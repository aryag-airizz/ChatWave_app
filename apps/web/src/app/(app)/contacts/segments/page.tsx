'use client';

import type { SegmentRules } from '@chatwave/contracts';
import { Filter, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Callout, EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useDeleteSegment, useSaveSegment, useSegments } from '@/features/contacts/hooks';
import { SegmentEditor, validRules } from '@/features/contacts/segment-editor';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { Segment } from '@/lib/types';

const NEW_RULES: SegmentRules = { match: 'all', conditions: [{ field: 'status', op: 'is', value: 'active' }] };

function SegmentDialog({ segment, onClose }: { segment: Segment | null; onClose: () => void }) {
  const save = useSaveSegment();
  const [name, setName] = useState(segment?.name ?? '');
  const [rules, setRules] = useState<SegmentRules>(segment?.rules ?? NEW_RULES);
  const ready = name.trim().length >= 2 && validRules(rules);

  return (
    <Dialog
      open
      onClose={onClose}
      title={segment ? 'Edit segment' : 'New segment'}
      description="A segment is a saved filter. It is worked out fresh each time you use it, so it always reflects your current contacts."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={!ready}
            onClick={() => save.mutate({ id: segment?.id, input: { name: name.trim(), rules } }, { onSuccess: () => (toast.success(segment ? 'Segment saved' : 'Segment created'), onClose()) })}
          >
            {segment ? 'Save changes' : 'Create segment'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {save.error && <Callout tone="danger">{errorMessage(save.error)}</Callout>}
        <Field label="Name">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} placeholder="Engaged in Kochi" />}</Field>
        <SegmentEditor rules={rules} onChange={setRules} />
      </div>
    </Dialog>
  );
}

export default function SegmentsPage() {
  const { can } = useSession();
  const { data, error, isPending, refetch } = useSegments();
  const remove = useDeleteSegment();
  const [editing, setEditing] = useState<Segment | 'new' | null>(null);
  const canManage = can('contacts.manage');
  const newButton = canManage && (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-4" aria-hidden />
      New segment
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Segments"
        description="Saved groups of contacts built from rules: tags, fields, replies and past campaigns. Use one as a campaign audience."
        back={{ href: '/contacts', label: 'Contacts' }}
        actions={data && data.length > 0 ? newButton : undefined}
      />
      <Card>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} retry={refetch} />
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={Filter} title="No segments yet" description="For example: contacts in Kochi who replied in the last 30 days and were not sent the last campaign." action={newButton} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Segment</Th>
                <Th className="text-right">Can be messaged</Th>
                <Th className="text-right">Left out</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((segment) => (
                <Tr key={segment.id}>
                  <Td>
                    <p className="font-medium">{segment.name}</p>
                    <p className="text-xs text-muted">
                      {segment.rules.conditions.length} {segment.rules.conditions.length === 1 ? 'rule' : `rules, match ${segment.rules.match}`}
                    </p>
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(segment.counts.eligible)}</Td>
                  <Td className="text-right text-muted tabular-nums">{formatNumber(segment.counts.total - segment.counts.eligible)}</Td>
                  <Td>
                    {canManage && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Edit ${segment.name}`} title="Edit" onClick={() => setEditing(segment)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${segment.name}`}
                          title="Delete"
                          onClick={() => window.confirm(`Delete the segment “${segment.name}”? Draft campaigns using it will need a new audience.`) && remove.mutate(segment.id, { onError: (e) => void toast.error(errorMessage(e)) })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <SegmentDialog segment={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
