'use client';

import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useMarkNotificationsRead, useNotifications } from './hooks';

/** The bell with an unread count; opening it lists recent notices and marks them read. */
export function NotificationBell({ align = 'left' }: { align?: 'left' | 'right' }) {
  const router = useRouter();
  const { data } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    // Unread notices stay highlighted while the list is open and clear when it closes.
    if (open && unread > 0) markRead.mutate();
    setOpen(!open);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="relative rounded-lg p-2 text-muted hover:bg-subtle hover:text-fg"
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] leading-4 font-semibold text-white" aria-hidden>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className={cn('absolute top-full z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-surface shadow-pop', align === 'right' ? 'right-0' : 'left-0')}
        >
          <p className="border-b border-border px-4 py-2.5 text-sm font-semibold">Notifications</p>
          {!data?.items.length ? (
            <p className="px-4 py-8 text-center text-[13px] text-muted">Nothing yet. Template approvals, finished campaigns and reply alerts show up here.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {data.items.map((notice) => (
                <li key={notice.id}>
                  <button
                    type="button"
                    disabled={!notice.href}
                    onClick={() => {
                      if (unread > 0) markRead.mutate();
                      setOpen(false);
                      if (notice.href) router.push(notice.href);
                    }}
                    className={cn('flex w-full gap-2.5 border-b border-border px-4 py-3 text-left last:border-b-0 enabled:hover:bg-subtle', !notice.readAt && 'bg-primary-soft/50')}
                  >
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', notice.readAt ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">{notice.title}</span>
                      {notice.body && <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">{notice.body}</span>}
                      <span className="mt-0.5 block text-xs text-faint">{formatRelative(notice.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
