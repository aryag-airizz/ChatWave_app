'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { useSession } from '@/features/session/session';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/admin/workspaces', label: 'Workspaces' },
  { href: '/admin/dead-letters', label: 'Failed webhooks' },
  { href: '/admin/rate-cards', label: 'Meta rates' },
];

/** The admin console is for AIRIZZ staff. The API enforces it; this only avoids showing broken pages. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { platformAdmin } = useSession();
  const pathname = usePathname();
  if (!platformAdmin)
    return (
      <Card>
        <EmptyState icon={ShieldAlert} title="This page is not available" description="The address may be wrong, or your account does not have access to it." />
      </Card>
    );
  return (
    <>
      <nav aria-label="Admin sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn('-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap', active ? 'border-primary text-fg' : 'border-transparent text-muted hover:text-fg')}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </>
  );
}
