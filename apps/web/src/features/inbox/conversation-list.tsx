'use client';

import { MessagesSquare, Search } from 'lucide-react';
import { Spinner } from '@/components/ui/feedback';
import { Input, Segmented } from '@/components/ui/form';
import { formatPhone, formatRelative, initials } from '@/lib/format';
import type { Conversation } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ConversationListProps {
  conversations: Conversation[] | undefined;
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  state: 'open' | 'resolved';
  onStateChange: (state: 'open' | 'resolved') => void;
  search: string;
  onSearchChange: (search: string) => void;
  mine: boolean;
  onMineChange: (mine: boolean) => void;
}

export function ConversationList({ conversations, loading, selectedId, onSelect, state, onStateChange, search, onSearchChange, mine, onMineChange }: ConversationListProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-faint" aria-hidden />
          <Input value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search name or number" aria-label="Search conversations" className="pl-9" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Segmented
            label="Conversation state"
            value={state}
            onChange={onStateChange}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'resolved', label: 'Resolved' },
            ]}
          />
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={mine} onChange={(e) => onMineChange(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Assigned to me
          </label>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : !conversations?.length ? (
          <div className="px-6 py-12 text-center">
            <MessagesSquare className="mx-auto size-8 text-faint" aria-hidden />
            <p className="mt-3 text-sm font-medium">{search ? 'No conversations match' : mine ? 'Nothing assigned to you' : state === 'open' ? 'No open conversations' : 'Nothing resolved yet'}</p>
            <p className="mt-1 text-[13px] leading-snug text-muted">{!search && !mine && state === 'open' && 'When a contact replies to a campaign or messages your number, it shows up here.'}</p>
          </div>
        ) : (
          <ul>
            {conversations.map((conversation) => {
              const name = conversation.contactName ?? formatPhone(conversation.contactPhone);
              const unread = conversation.unreadCount > 0;
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(conversation.id)}
                    aria-current={conversation.id === selectedId ? 'true' : undefined}
                    className={cn('flex w-full gap-3 border-b border-border px-3 py-3 text-left transition-colors hover:bg-subtle', conversation.id === selectedId && 'bg-primary-soft hover:bg-primary-soft')}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-subtle text-[13px] font-semibold text-muted">{initials(conversation.contactName, '#')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn('truncate text-sm', unread ? 'font-semibold' : 'font-medium')}>{name}</span>
                        <span className="shrink-0 text-xs text-faint">{formatRelative(conversation.lastMessageAt)}</span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className={cn('truncate text-[13px]', unread ? 'text-fg' : 'text-muted')}>
                          {conversation.lastMessageDirection === 'out' && 'You: '}
                          {conversation.lastMessagePreview}
                        </span>
                        {unread && (
                          <span className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] leading-5 font-semibold text-primary-fg" aria-label={`${conversation.unreadCount} unread`}>
                            {conversation.unreadCount}
                          </span>
                        )}
                      </span>
                      {(conversation.sourceCampaign || conversation.assigneeName) && (
                        <span className="mt-0.5 block truncate text-xs text-faint">
                          {[conversation.sourceCampaign && `From “${conversation.sourceCampaign}”`, conversation.assigneeName && `→ ${conversation.assigneeName}`].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
