'use client';

import { CONTACT_STATUSES } from '@chatwave/contracts';
import { ChevronLeft, ChevronRight, Download, Filter, Plus, Search, Upload, Users } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button, buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { AddContactDialog } from '@/features/contacts/add-contact-dialog';
import { useContacts, useResubscribe, useTags } from '@/features/contacts/hooks';
import { useSession } from '@/features/session/session';
import { downloadFile, errorMessage } from '@/lib/api';
import { formatDate, formatNumber, formatPhone } from '@/lib/format';

export default function ContactsPage() {
  const { can } = useSession();
  const [search, setSearch] = useState('');
  const [tagId, setTagId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const deferredSearch = useDeferredValue(search.trim());
  const { data, error, isPending, refetch } = useContacts({ search: deferredSearch || undefined, tagId: tagId || undefined, status: status || undefined, page });
  const { data: tags } = useTags();
  const resubscribe = useResubscribe();

  const filtered = !!(deferredSearch || tagId || status);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => (setter(value), setPage(1));

  return (
    <>
      <PageHeader
        title="Contacts"
        description="Everyone your business can message on WhatsApp, with their consent record and tags."
        actions={
          <>
            {can('contacts.export') && (
              <Button variant="secondary" onClick={() => downloadFile('/contacts/export.csv', 'contacts.csv').catch((e) => toast.error(errorMessage(e)))}>
                <Download className="size-4" aria-hidden />
                Export
              </Button>
            )}
            <Link href="/contacts/segments" className={buttonClass('secondary')}>
              <Filter className="size-4" aria-hidden />
              Segments
            </Link>
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden />
              Add contact
            </Button>
            <Link href="/contacts/import" className={buttonClass()}>
              <Upload className="size-4" aria-hidden />
              Import file
            </Link>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-faint" aria-hidden />
          <Input value={search} onChange={(e) => resetPage(setSearch)(e.target.value)} placeholder="Search name or number" aria-label="Search contacts" className="pl-9" />
        </div>
        <Select value={tagId} onChange={(e) => resetPage(setTagId)(e.target.value)} aria-label="Filter by tag" className="w-auto min-w-36">
          <option value="">All tags</option>
          {tags?.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name} ({formatNumber(tag.contacts)})
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => resetPage(setStatus)(e.target.value)} aria-label="Filter by status" className="w-auto min-w-36">
          <option value="">All statuses</option>
          {CONTACT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === 'opted_out' ? 'Opted out' : s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </Select>
      </div>

      <Card>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} retry={refetch} />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={filtered ? 'No contacts match these filters' : 'No contacts yet'}
            description={filtered ? 'Clear a filter or try a different search.' : 'Import a CSV or Excel file of people who agreed to hear from you on WhatsApp.'}
            action={
              !filtered && (
                <Link href="/contacts/import" className={buttonClass()}>
                  Import file
                </Link>
              )
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Contact</Th>
                  <Th>Tags</Th>
                  <Th>Status</Th>
                  <Th>Consent</Th>
                  <Th>Added</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((contact) => (
                  <Tr key={contact.id}>
                    <Td>
                      <Link href={`/contacts/${contact.id}`} className="font-medium hover:text-primary hover:underline">
                        {contact.name ?? formatPhone(contact.phoneE164)}
                      </Link>
                      {contact.name && <p className="text-xs text-muted tabular-nums">{formatPhone(contact.phoneE164)}</p>}
                    </Td>
                    <Td>
                      <div className="flex max-w-56 flex-wrap gap-1">
                        {contact.tags.map((tag) => (
                          <Badge key={tag.id}>{tag.name}</Badge>
                        ))}
                      </div>
                    </Td>
                    <Td>
                      <StatusBadge status={contact.status === 'active' && contact.marketingOptOut ? 'opted_out' : contact.status} />
                    </Td>
                    <Td className="max-w-48 truncate text-muted" title={contact.consentSource ?? undefined}>
                      {contact.consentSource ?? '–'}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">{formatDate(contact.createdAt)}</Td>
                    <Td className="text-right">
                      {(contact.status === 'opted_out' || contact.marketingOptOut) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            window.confirm('Resubscribe this contact? Only do this if they asked to hear from you again.') &&
                            resubscribe.mutate(contact.id, { onSuccess: () => toast.success('Contact resubscribed'), onError: (e) => toast.error(errorMessage(e)) })
                          }
                        >
                          Resubscribe
                        </Button>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px] text-muted">
              <span>
                {formatNumber((data.page - 1) * data.limit + 1)}–{formatNumber(Math.min(data.page * data.limit, data.total))} of {formatNumber(data.total)}
              </span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="px-1 tabular-nums">
                  Page {page} of {pages}
                </span>
                <Button variant="ghost" size="icon" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
      <AddContactDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
