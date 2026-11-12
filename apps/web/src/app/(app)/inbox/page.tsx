'use client';

import { FlaskConical, MessagesSquare, RefreshCw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/feedback';
import { ConversationList } from '@/features/inbox/conversation-list';
import { useConversations } from '@/features/inbox/hooks';
import { SimulateDialog } from '@/features/inbox/simulate-dialog';
import { ThreadView } from '@/features/inbox/thread-view';
import { useSession } from '@/features/session/session';
import { cn } from '@/lib/utils';

function Inbox() {
  const router = useRouter();
  const selectedId = useSearchParams().get('c');
  const { mockMode } = useSession();
  const queryClient = useQueryClient();
  const [state, setState] = useState<'open' | 'resolved'>('open');
  const [search, setSearch] = useState('');
  const [mine, setMine] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const { data, isPending } = useConversations({ state, search: useDeferredValue(search.trim()), mine });
  const select = (id: string | null) => router.replace(id ? `/inbox?c=${id}` : '/inbox', { scroll: false });

  return (
    // Fills the viewport below the mobile top bar; each pane scrolls on its own.
    <div className="flex h-[calc(100dvh-3.5rem)] bg-surface lg:h-dvh">
      <section aria-label="Conversations" className={cn('w-full flex-col border-r border-border md:flex md:w-80 lg:w-[22rem]', selectedId ? 'hidden' : 'flex')}>
        <div className="flex items-center justify-between px-4 pt-4 pb-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Inbox</h1>
            <Button variant="ghost" size="sm" onClick={() => void queryClient.invalidateQueries({ queryKey: ['conversations'] })} aria-label="Refresh conversations and messages">
              <RefreshCw className="size-4" aria-hidden /> Refresh
            </Button>
          </div>
          {mockMode && (
            <Button variant="secondary" size="sm" onClick={() => setSimulating(true)}>
              <FlaskConical className="size-4" aria-hidden />
              Simulate reply
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1">
          <ConversationList conversations={data} loading={isPending} selectedId={selectedId} onSelect={select} state={state} onStateChange={setState} search={search} onSearchChange={setSearch} mine={mine} onMineChange={setMine} />
        </div>
      </section>
      <section aria-label="Conversation" className={cn('min-w-0 flex-1', selectedId ? 'block' : 'hidden md:block')}>
        {selectedId ? (
          <ThreadView key={selectedId} conversationId={selectedId} onBack={() => select(null)} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center bg-bg px-6 text-center">
            <MessagesSquare className="size-10 text-faint" aria-hidden />
            <p className="mt-3 text-sm font-medium">Choose a conversation</p>
            <p className="mt-1 max-w-xs text-[13px] text-muted">Reply with text or an image within 24 hours of a contact’s last message. After that, send an approved template.</p>
          </div>
        )}
      </section>
      <SimulateDialog open={simulating} onClose={() => setSimulating(false)} />
    </div>
  );
}

export default function InboxPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Inbox />
    </Suspense>
  );
}
