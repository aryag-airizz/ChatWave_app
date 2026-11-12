import { AlertTriangle, CircleAlert, Info, Loader2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-muted', className)} aria-label="Loading" />;
}

export function PageLoader() {
  return (
    <div className="flex min-h-64 items-center justify-center">
      <Spinner className="size-6" />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-subtle', className)} />;
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

/** An empty screen is an invitation to act: say what goes here and offer the next step. */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg">
        <Icon className="size-6" aria-hidden />
      </div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const CALLOUTS = {
  info: { icon: Info, className: 'bg-info-soft text-info-soft-fg' },
  warning: { icon: AlertTriangle, className: 'bg-warning-soft text-warning-soft-fg' },
  danger: { icon: CircleAlert, className: 'bg-danger-soft text-danger-soft-fg' },
} as const;

export function Callout({ tone = 'info', title, children, className }: { tone?: keyof typeof CALLOUTS; title?: string; children?: ReactNode; className?: string }) {
  const { icon: Icon, className: toneClass } = CALLOUTS[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-lg px-3.5 py-3 text-[13px] leading-relaxed', toneClass, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Callout tone="danger" title="This could not be loaded">
      <p>{error instanceof Error ? error.message : 'Something went wrong.'}</p>
      {retry && (
        <button type="button" onClick={retry} className="mt-1 font-semibold underline">
          Try again
        </button>
      )}
    </Callout>
  );
}
