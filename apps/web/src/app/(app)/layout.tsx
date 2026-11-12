'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { SessionProvider } from '@/features/session/session';

export default function AppLayout({ children }: { children: ReactNode }) {
  // The inbox fills the viewport with its own two-pane layout.
  const flush = usePathname().startsWith('/inbox');
  return (
    <SessionProvider>
      <AppShell flush={flush}>{children}</AppShell>
    </SessionProvider>
  );
}
