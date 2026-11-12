'use client';

import { ArrowDownLeft, ArrowUpRight, StickyNote } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, PageLoader, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { useContact, useContactActivity, useUpdateContact } from '@/features/contacts/hooks';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatPhone } from '@/lib/format';
import type { Contact } from '@/lib/types';

function EditDetails({ contact }: { contact: Contact }) {
  const update = useUpdateContact(contact.id);
  const [name, setName] = useState(contact.name ?? '');
  const [tags, setTags] = useState(contact.tags.map((t) => t.name).join(', '));
  const dirty = name !== (contact.name ?? '') || tags !== contact.tags.map((t) => t.name).join(', ');
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(
          { name: name.trim() || null, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) },
          { onSuccess: () => toast.success('Contact saved'), onError: (e) => void toast.error(errorMessage(e)) },
        );
      }}
    >
      <Field label="Name">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Tags" hint="Separate with commas.">
        {(props) => <Input {...props} value={tags} onChange={(e) => setTags(e.target.value)} />}
      </Field>
      <Button type="submit" size="sm" loading={update.isPending} disabled={!dirty}>
        Save
      </Button>
    </form>
  );
}

export default function ContactPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useSession();
  const { data: contact, error, isPending, refetch } = useContact(id);
  const { data: activity } = useContactActivity(id);

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;
  const attributes = Object.entries(contact.attributes);
  const optedOut = contact.status === 'opted_out' || contact.marketingOptOut;

  return (
    <>
      <PageHeader
        title={contact.name ?? formatPhone(contact.phoneE164)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{formatPhone(contact.phoneE164)}</span>
            <StatusBadge status={contact.status === 'active' && optedOut ? 'opted_out' : contact.status} />
          </span>
        }
        back={{ href: '/contacts', label: 'Contacts' }}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              {can('contacts.manage') ? (
                <EditDetails key={contact.tags.map((t) => t.id).join() + contact.name} contact={contact} />
              ) : (
                <div className="flex flex-wrap gap-1">
                  {contact.tags.map((tag) => (
                    <Badge key={tag.id}>{tag.name}</Badge>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Consent" />
            <CardBody>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-faint">Agreed through</dt>
                  <dd className="font-medium">{contact.consentSource ?? 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-faint">Recorded on</dt>
                  <dd className="font-medium">{formatDate(contact.consentAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-faint">Last message from them</dt>
                  <dd className="font-medium">{formatDateTime(contact.lastInboundAt)}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>
          {attributes.length > 0 && (
            <Card>
              <CardHeader title="Fields" description="From your imports. Usable as template variables." />
              <CardBody>
                <dl className="space-y-3 text-sm">
                  {attributes.map(([key, value]) => (
                    <div key={key}>
                      <dt className="text-xs text-faint">{key}</dt>
                      <dd className="font-medium break-words">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Campaigns" />
            {!activity ? (
              <CardBody>
                <Spinner />
              </CardBody>
            ) : activity.campaigns.length === 0 ? (
              <CardBody className="text-sm text-muted">Not in any campaign yet.</CardBody>
            ) : (
              <ul>
                {activity.campaigns.map((membership) => (
                  <li key={membership.campaignId} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3 text-sm last:border-b-0">
                    <Link href={`/campaigns/${membership.campaignId}`} className="font-medium hover:text-primary hover:underline">
                      {membership.name}
                    </Link>
                    <span className="text-[13px] text-muted">
                      {membership.status === 'stopped' ? `Stopped: ${membership.stoppedReason ?? 'stopped'}` : `Enrolled ${formatDate(membership.enrolledAt)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Messages" description="The 50 most recent, newest first." />
            {!activity ? (
              <CardBody>
                <Spinner />
              </CardBody>
            ) : activity.timeline.length === 0 ? (
              <CardBody className="text-sm text-muted">No messages yet.</CardBody>
            ) : (
              <ol>
                {activity.timeline.map((message) => {
                  const Icon = message.type === 'note' ? StickyNote : message.direction === 'in' ? ArrowDownLeft : ArrowUpRight;
                  const failed = message.status === 'failed' || message.status === 'skipped';
                  return (
                    <li key={message.id} className="flex gap-3 border-b border-border px-5 py-3 last:border-b-0">
                      <Icon className={`mt-0.5 size-4 shrink-0 ${message.direction === 'in' ? 'text-primary' : 'text-faint'}`} aria-label={message.type === 'note' ? 'Note' : message.direction === 'in' ? 'Received' : 'Sent'} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm break-words">{message.text ?? (message.templateName ? `Template: ${message.templateName}` : 'Message')}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {formatDateTime(message.createdAt)}
                          {message.campaignName && ` · ${message.campaignName}`}
                          {message.direction === 'out' && message.type !== 'note' && ` · ${failed ? (message.errorMessage ?? message.status) : message.status}`}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
