'use client';

import type { Capability } from '@chatwave/contracts';
import { ROLE_LABELS } from '@chatwave/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  BellRing,
  Building2,
  Check,
  ChevronsUpDown,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  MessagesSquare,
  OctagonPause,
  Plus,
  ShieldCheck,
  Smartphone,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NotificationBell } from '@/features/notifications/notification-bell';
import { useSession } from '@/features/session/session';
import { api } from '@/lib/api';
import { initials } from '@/lib/format';
import type { Overview } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Logo } from './logo';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Hidden from roles without this capability. */
  requires?: Capability;
}

const MAIN: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/inbox', label: 'Inbox', icon: MessagesSquare, requires: 'inbox.reply' },
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone, requires: 'reports.view' },
  { href: '/templates', label: 'Templates', icon: MessageSquareText, requires: 'content.manage' },
  { href: '/media', label: 'Media', icon: ImageIcon, requires: 'content.manage' },
  { href: '/contacts', label: 'Contacts', icon: Users, requires: 'contacts.manage' },
];

const SETTINGS: NavItem[] = [
  { href: '/settings/whatsapp', label: 'WhatsApp numbers', icon: Smartphone, requires: 'connections.manage' },
  { href: '/settings/alerts', label: 'Alerts', icon: BellRing },
  { href: '/settings/team', label: 'Team', icon: UsersRound },
  { href: '/settings/workspace', label: 'Workspace', icon: Building2, requires: 'members.manage' },
];

/** Shown only to AIRIZZ platform admins; the console has its own tabs. */
const ADMIN: NavItem = { href: '/admin', label: 'AIRIZZ admin', icon: ShieldCheck };

function useClickOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handle = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [onOutside]);
  return ref;
}

function WorkspaceSwitcher() {
  const { workspace, workspaces, switchWorkspace } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-left hover:bg-subtle"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-xs font-semibold text-primary-soft-fg">
          {initials(workspace.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{workspace.name}</span>
          <span className="block text-xs text-muted">{ROLE_LABELS[workspace.role]}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-faint" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute inset-x-0 top-full z-30 mt-1 rounded-lg border border-border bg-surface p-1 shadow-pop">
          <p className="px-2 py-1.5 text-xs font-medium text-faint">Your workspaces</p>
          {workspaces.map((w) => (
            <button
              key={w.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                if (w.id !== workspace.id) switchWorkspace(w.id);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-subtle"
            >
              <span className="min-w-0 flex-1 truncate">{w.name}</span>
              {w.id === workspace.id && <Check className="size-4 text-primary" aria-hidden />}
            </button>
          ))}
          <Link href="/onboarding?new=1" role="menuitem" className="mt-1 flex items-center gap-2 border-t border-border px-2 py-2 text-sm text-muted hover:text-fg">
            <Plus className="size-4" aria-hidden />
            New workspace
          </Link>
        </div>
      )}
    </div>
  );
}

function NavLink({ item, badge, onNavigate }: { item: NavItem; badge?: number; onNavigate: () => void }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors',
        active ? 'bg-primary-soft text-primary-soft-fg' : 'text-muted hover:bg-subtle hover:text-fg',
      )}
    >
      <item.icon className="size-[18px] shrink-0" aria-hidden />
      <span className="flex-1 truncate">{item.label}</span>
      {!!badge && (
        <span className="rounded-full bg-primary px-1.5 text-[11px] leading-5 font-semibold text-primary-fg" aria-label={`${badge} unread`}>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </Link>
  );
}

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { user, can, mockMode, platformAdmin, signOut } = useSession();
  const { data: overview } = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/reports/overview'), refetchInterval: 20_000 });
  const visible = (items: NavItem[]) => items.filter((item) => !item.requires || can(item.requires));

  return (
    <div className="flex h-full flex-col gap-5 p-3">
      <div className="flex items-center justify-between px-1.5 pt-2">
        <Logo />
        <span className="hidden lg:block">
          <NotificationBell />
        </span>
      </div>
      <WorkspaceSwitcher />
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto">
        <div className="space-y-0.5">
          {visible(MAIN).map((item) => (
            <NavLink key={item.href} item={item} onNavigate={onNavigate} badge={item.href === '/inbox' ? overview?.setup.unread : undefined} />
          ))}
        </div>
        <div className="space-y-0.5">
          <p className="px-2.5 pb-1 text-xs font-medium text-faint">Settings</p>
          {visible(SETTINGS).map((item) => (
            <NavLink key={item.href} item={item} onNavigate={onNavigate} />
          ))}
        </div>
        {platformAdmin && <NavLink item={ADMIN} onNavigate={onNavigate} />}
      </nav>
      {mockMode && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-snug text-warning-soft-fg">
          <strong className="font-semibold">Test mode.</strong> Meta is simulated: nothing reaches real phones.
        </p>
      )}
      <div className="flex items-center gap-2.5 border-t border-border px-1 pt-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-semibold">{initials(user.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{user.name}</span>
          <span className="block truncate text-xs text-muted">{user.email}</span>
        </span>
        <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded-md p-2 text-muted hover:bg-subtle hover:text-fg">
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** The signed-in frame: sidebar on wide screens, a drawer on phones. */
export function AppShell({ children, flush }: { children: ReactNode; flush?: boolean }) {
  const [drawer, setDrawer] = useState(false);
  const { workspace, can } = useSession();
  const suspended = workspace.status === 'suspended';
  const held = suspended || workspace.sendingPaused;
  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-border bg-surface lg:block">
        <Sidebar onNavigate={() => undefined} />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 lg:hidden">
        <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="-ml-1 rounded-md p-2 text-muted hover:bg-subtle">
          <Menu className="size-5" />
        </button>
        <span className="flex-1">
          <Logo />
        </span>
        <NotificationBell align="right" />
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface shadow-pop">
            <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="absolute top-3 right-3 rounded-md p-2 text-muted hover:bg-subtle">
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      {held && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-danger px-4 py-2 text-center text-[13px] font-medium text-white">
          <OctagonPause className="size-4 shrink-0" aria-hidden />
          {suspended
            ? 'AIRIZZ has suspended sending for this workspace. Nothing is going out. Contact support to resolve it.'
            : 'All sending is paused for this workspace. Campaigns and replies wait until it is turned back on.'}
          {!suspended && can('members.manage') && (
            <Link href="/settings/workspace" className="underline">
              Turn sending back on
            </Link>
          )}
        </div>
      )}

      <main className={cn(!flush && 'mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8')}>{children}</main>
    </div>
  );
}
