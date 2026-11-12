'use client';

import { adminCreateWorkspaceSchema } from '@chatwave/contracts';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, StatusBadge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Callout, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useAdminWorkspaces, useCreateAdminWorkspace, useSetSuspended } from '@/features/admin/hooks';
import { errorMessage } from '@/lib/api';
import { formatNumber, formatRelative } from '@/lib/format';
import { TIMEZONES } from '@/lib/timezones';
import type { AdminWorkspace } from '@/lib/types';

const QUALITY: Record<string, { label: string; tone: Tone }> = {
  GREEN: { label: 'High', tone: 'success' },
  YELLOW: { label: 'Medium', tone: 'warning' },
  RED: { label: 'Low', tone: 'danger' },
};

function CreateDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateAdminWorkspace();
  const [name, setName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const parsed = adminCreateWorkspaceSchema.safeParse({ name, ownerEmail, timezone });

  return (
    <Dialog
      open
      onClose={onClose}
      title="New workspace"
      description="Creates the workspace and invites its owner. They become the owner when they sign up or sign in with this email. No email is sent yet, so let them know."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending} disabled={!parsed.success} onClick={() => parsed.success && create.mutate(parsed.data, { onSuccess: () => (toast.success('Workspace created'), onClose()) })}>
            Create workspace
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {create.error && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
        <Field label="Business name">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Owner's email">{(props) => <Input {...props} type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />}</Field>
        <Field label="Time zone">
          {(props) => (
            <Select {...props} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Dialog>
  );
}

export default function AdminWorkspacesPage() {
  const { data, error, isPending, refetch } = useAdminWorkspaces();
  const setSuspended = useSetSuspended();
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<AdminWorkspace | null>(null);

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;
  const suspend = target?.status === 'active';

  return (
    <>
      <PageHeader
        title="Workspaces"
        description="Every customer workspace on ChatWave."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            New workspace
          </Button>
        }
      />
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>Workspace</Th>
              <Th>Status</Th>
              <Th className="text-right">Numbers</Th>
              <Th>Quality</Th>
              <Th className="text-right">Contacts</Th>
              <Th className="text-right">Sent this month</Th>
              <Th>Last activity</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {data.map((workspace) => {
              const quality = QUALITY[workspace.worst_quality ?? ''];
              return (
                <Tr key={workspace.id}>
                  <Td>
                    <p className="font-medium">{workspace.name}</p>
                    <p className="text-xs text-muted">
                      {workspace.owner_email ?? (workspace.pending_owner ? `${workspace.pending_owner} (invited)` : 'No owner')} · {workspace.members} {workspace.members === 1 ? 'member' : 'members'}
                    </p>
                  </Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      <StatusBadge status={workspace.status === 'suspended' ? 'stopped' : 'active'} />
                      {workspace.sending_paused && <Badge tone="warning">Sending paused</Badge>}
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums">{workspace.numbers}</Td>
                  <Td>{quality ? <Badge tone={quality.tone}>{quality.label}</Badge> : <span className="text-muted">–</span>}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(workspace.contacts)}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(workspace.messages_this_month)}</Td>
                  <Td className="whitespace-nowrap text-muted">{workspace.last_activity ? `${formatRelative(workspace.last_activity)} ago`.replace('now ago', 'just now') : '–'}</Td>
                  <Td className="text-right">
                    <Button variant={workspace.status === 'active' ? 'danger-ghost' : 'secondary'} size="sm" onClick={() => setTarget(workspace)}>
                      {workspace.status === 'active' ? 'Suspend' : 'Lift suspension'}
                    </Button>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {creating && <CreateDialog onClose={() => setCreating(false)} />}
      <Dialog
        open={!!target}
        onClose={() => setTarget(null)}
        title={suspend ? `Suspend ${target?.name}?` : `Lift the suspension on ${target?.name}?`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={suspend ? 'danger' : 'primary'}
              loading={setSuspended.isPending}
              onClick={() =>
                target &&
                setSuspended.mutate(
                  { id: target.id, suspended: !!suspend },
                  { onSuccess: () => (toast.success(suspend ? 'Workspace suspended' : 'Suspension lifted'), setTarget(null)), onError: (e) => void toast.error(errorMessage(e)) },
                )
              }
            >
              {suspend ? 'Suspend sending' : 'Lift suspension'}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          {suspend
            ? 'All sending from this workspace stops at once and its members see a banner. Their data stays, and they can still read the inbox.'
            : 'Sending is allowed again and messages that were waiting go out.'}
        </p>
      </Dialog>
    </>
  );
}
