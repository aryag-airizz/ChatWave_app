'use client';

import { AlertCircle, Check, CheckCheck, CheckCircle2, ChevronLeft, Clock, RotateCcw, StickyNote } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { useMembers } from '@/features/team/hooks';
import { formatWhatsApp } from '@/features/templates/phone-preview';
import { errorMessage } from '@/lib/api';
import { formatDate, formatPhone, formatTime, initials } from '@/lib/format';
import type { ThreadMessage } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Composer } from './composer';
import { useThread, useUpdateConversation } from './hooks';

function StatusTick({ message }: { message: ThreadMessage }) {
  if (message.status === 'failed' || message.status === 'skipped') return <AlertCircle className="size-3.5 text-danger" aria-label="Not sent" />;
  if (message.status === 'read') return <CheckCheck className="size-3.5 text-[#53bdeb]" aria-label="Read" />;
  if (message.status === 'delivered') return <CheckCheck className="size-3.5" aria-label="Delivered" />;
  if (message.status === 'sent') return <Check className="size-3.5" aria-label="Sent" />;
  return <Clock className="size-3" aria-label="Sending" />;
}

/** An internal note: visible to the team only, drawn apart from the chat bubbles. */
function Note({ message }: { message: ThreadMessage }) {
  return (
    <li className="flex justify-center py-1">
      <div className="max-w-[85%] rounded-lg bg-warning-soft px-3 py-2 text-[13px] leading-snug text-warning-soft-fg sm:max-w-[70%]">
        <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold">
          <StickyNote className="size-3.5" aria-hidden />
          Note from {message.sentByName ?? 'a teammate'} · {formatTime(message.createdAt)}
        </p>
        <p className="break-words whitespace-pre-wrap">{message.text}</p>
      </div>
    </li>
  );
}

function Bubble({ message }: { message: ThreadMessage }) {
  const out = message.direction === 'out';
  const failed = message.status === 'failed' || message.status === 'skipped';
  const source = !out ? null : message.campaignName ? `Campaign: ${message.campaignName}` : message.templateName ? `Template: ${message.templateName}` : message.sentByName;
  return (
    <li className={cn('flex flex-col', out ? 'items-end' : 'items-start')}>
      <div className={cn('max-w-[85%] rounded-lg px-2 py-1.5 text-[14px] leading-snug text-chat-fg shadow-sm sm:max-w-[70%]', out ? 'rounded-tr-none bg-chat-out' : 'rounded-tl-none bg-chat-in', failed && 'opacity-70')}>
        {message.media && (
          <a href={message.media.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={message.media.thumbUrl} alt={message.media.name} className="mb-1 max-h-56 w-full rounded-md object-cover" />
          </a>
        )}
        {message.text && <p className="px-1 break-words whitespace-pre-wrap">{formatWhatsApp(message.text)}</p>}
        <p className="mt-0.5 flex items-center justify-end gap-1 px-1 text-[11px] text-chat-meta">
          {formatTime(message.createdAt)}
          {out && <StatusTick message={message} />}
        </p>
      </div>
      {(source || failed) && (
        <p className={cn('mt-0.5 px-1 text-[11px]', failed ? 'text-danger' : 'text-muted')}>{failed ? (message.errorMessage ?? 'Not sent') : source}</p>
      )}
    </li>
  );
}

function windowLabel(expiresAt: string | null) {
  if (!expiresAt) return null;
  const remaining = new Date(expiresAt).getTime() - Date.now();
  if (remaining <= 0) return null;
  const hours = Math.floor(remaining / 3_600_000);
  return hours >= 1 ? `${hours}h left to reply` : `${Math.max(1, Math.floor(remaining / 60_000))}m left to reply`;
}

export function ThreadView({ conversationId, onBack }: { conversationId: string; onBack: () => void }) {
  const { data, error, isPending, refetch } = useThread(conversationId);
  const update = useUpdateConversation(conversationId);
  const { data: team } = useMembers();
  const end = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count, conversationId]);

  if (isPending) return <PageLoader />;
  if (error)
    return (
      <div className="p-5">
        <ErrorState error={error} retry={refetch} />
      </div>
    );

  const { contact, conversation, messages } = data;
  const remaining = windowLabel(conversation.windowExpiresAt);
  const optedOut = contact.status !== 'active';
  const resolved = conversation.state === 'resolved';
  let lastDay = '';

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-border bg-surface px-3 py-2.5 sm:px-4">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="-ml-1 rounded-md p-1.5 text-muted hover:bg-subtle md:hidden">
          <ChevronLeft className="size-5" />
        </button>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-[13px] font-semibold text-muted">{initials(contact.name, '#')}</span>
        <div className="min-w-0 flex-1">
          <Link href={`/contacts/${contact.id}`} className="block truncate text-sm font-semibold hover:text-primary hover:underline">
            {contact.name ?? formatPhone(contact.phoneE164)}
          </Link>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {contact.name && <span className="tabular-nums">{formatPhone(contact.phoneE164)}</span>}
            {contact.tags.slice(0, 3).map((tag) => (
              <Badge key={tag.id}>{tag.name}</Badge>
            ))}
          </p>
        </div>
        {optedOut ? <Badge tone="warning">Opted out</Badge> : remaining ? <Badge tone="success">{remaining}</Badge> : <Badge>Window closed</Badge>}
        <Select
          aria-label="Assigned to"
          value={conversation.assigneeId ?? ''}
          onChange={(e) => update.mutate({ assigneeId: e.target.value || null }, { onError: (err) => toast.error(errorMessage(err)) })}
          className="hidden h-8 w-36 text-[13px] sm:block"
        >
          <option value="">Unassigned</option>
          {team?.members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </Select>
        <Button
          variant="secondary"
          size="sm"
          loading={update.isPending}
          onClick={() => update.mutate({ state: resolved ? 'open' : 'resolved' }, { onSuccess: () => toast.success(resolved ? 'Conversation reopened' : 'Marked as resolved'), onError: (e) => toast.error(errorMessage(e)) })}
        >
          {resolved ? <RotateCcw className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
          <span className="hidden sm:inline">{resolved ? 'Reopen' : 'Resolve'}</span>
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto bg-chat-bg px-3 py-4 sm:px-6">
        <ol className="mx-auto max-w-3xl space-y-1.5">
          {messages.map((message) => {
            const day = formatDate(message.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            return (
              <Fragment key={message.id}>
                {showDay && (
                  <li className="flex justify-center py-2">
                    <span className="rounded-md bg-chat-in px-2.5 py-1 text-[11px] font-medium text-chat-meta shadow-sm">{day}</span>
                  </li>
                )}
                {message.type === 'note' ? <Note message={message} /> : <Bubble message={message} />}
              </Fragment>
            );
          })}
        </ol>
        <div ref={end} />
      </div>

      <Composer conversationId={conversationId} connectionId={conversation.connectionId} windowOpen={!!remaining} optedOut={optedOut} />
    </div>
  );
}
