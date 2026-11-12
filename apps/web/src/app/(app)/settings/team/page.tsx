'use client';

import { inviteMemberSchema, ROLE_LABELS, ROLES, type Role } from '@chatwave/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/session/session';
import { useMembers } from '@/features/team/hooks';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';

type InvitableRole = Exclude<Role, 'owner'>;
const INVITABLE = ROLES.filter((role): role is InvitableRole => role !== 'owner');
const ROLE_HELP: Record<InvitableRole, string> = {
  admin: 'Everything except deleting the workspace.',
  campaign_manager: 'Media, templates, contacts, campaigns and reports.',
  agent: 'Reads and replies to conversations.',
  viewer: 'Read-only reports.',
};

export default function TeamPage() {
  const { can, user } = useSession();
  const queryClient = useQueryClient();
  const canManage = can('members.manage');
  const { data, error, isPending, refetch } = useMembers();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitableRole>('campaign_manager');

  const options = { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['members'] }), onError: (e: unknown) => void toast.error(errorMessage(e)) };
  const invite = useMutation({ mutationFn: (input: { email: string; role: InvitableRole }) => api('/invitations', { method: 'POST', body: input }), ...options });
  const changeRole = useMutation({ mutationFn: (input: { id: string; role: InvitableRole }) => api(`/members/${input.id}`, { method: 'PATCH', body: { role: input.role } }), ...options });
  const removeMember = useMutation({ mutationFn: (id: string) => api(`/members/${id}`, { method: 'DELETE' }), ...options });
  const cancelInvite = useMutation({ mutationFn: (id: string) => api(`/invitations/${id}`, { method: 'DELETE' }), ...options });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = inviteMemberSchema.safeParse({ email, role });
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? 'Check the email address');
    invite.mutate(parsed.data, { onSuccess: () => (toast.success(`${parsed.data.email} can now join`), setEmail(''), void queryClient.invalidateQueries({ queryKey: ['members'] })) });
  };

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;

  return (
    <>
      <PageHeader title="Team" description="People who can work in this workspace, and what each of them can do." />
      <div className="space-y-6">
        {canManage && (
          <Card>
            <CardHeader title="Invite a teammate" description="They join this workspace when they sign up or sign in with this email. ChatWave does not email the invitation yet, so let them know." />
            <CardBody>
              <form onSubmit={submit} className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto]">
                <Field label="Email">{(props) => <Input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" required />}</Field>
                <Field label="Role" hint={ROLE_HELP[role]}>
                  {(props) => (
                    <Select {...props} value={role} onChange={(e) => setRole(e.target.value as InvitableRole)}>
                      {INVITABLE.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Button type="submit" loading={invite.isPending} className="sm:mt-[1.6rem]">
                  <UserPlus className="size-4" aria-hidden />
                  Invite
                </Button>
              </form>
            </CardBody>
          </Card>
        )}

        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Member</Th>
                <Th>Role</Th>
                <Th>Joined</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((member) => {
                const editable = canManage && member.role !== 'owner' && member.userId !== user.id;
                return (
                  <Tr key={member.id}>
                    <Td>
                      <p className="font-medium">
                        {member.name}
                        {member.userId === user.id && <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>}
                      </p>
                      <p className="text-xs text-muted">{member.email}</p>
                    </Td>
                    <Td>
                      {editable ? (
                        <Select value={member.role} onChange={(e) => changeRole.mutate({ id: member.id, role: e.target.value as InvitableRole })} aria-label={`Role for ${member.name}`} className="h-9 w-44">
                          {INVITABLE.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        ROLE_LABELS[member.role]
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">{formatDate(member.joinedAt)}</Td>
                    <Td className="text-right">
                      {editable && (
                        <Button variant="ghost" size="icon" aria-label={`Remove ${member.name}`} title="Remove" onClick={() => window.confirm(`Remove ${member.name} from this workspace? They lose access immediately.`) && removeMember.mutate(member.id)}>
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </Td>
                  </Tr>
                );
              })}
              {data.invitations.map((invitation) => (
                <Tr key={invitation.id}>
                  <Td>
                    <p className="font-medium">{invitation.email}</p>
                    <Badge tone="warning">Invited, not joined yet</Badge>
                  </Td>
                  <Td>{ROLE_LABELS[invitation.role]}</Td>
                  <Td className="whitespace-nowrap text-muted">{formatDate(invitation.invitedAt)}</Td>
                  <Td className="text-right">
                    {canManage && (
                      <Button variant="ghost" size="icon" aria-label={`Cancel invitation for ${invitation.email}`} title="Cancel invitation" onClick={() => cancelInvite.mutate(invitation.id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
