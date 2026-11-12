import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  neutral: 'bg-subtle text-muted',
  success: 'bg-primary-soft text-primary-soft-fg',
  warning: 'bg-warning-soft text-warning-soft-fg',
  danger: 'bg-danger-soft text-danger-soft-fg',
  info: 'bg-info-soft text-info-soft-fg',
} as const;

export type Tone = keyof typeof TONES;

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
      {children}
    </span>
  );
}

const STATUS_TONES: Record<string, Tone> = {
  // campaigns
  draft: 'neutral',
  scheduled: 'info',
  running: 'success',
  paused: 'warning',
  completed: 'neutral',
  cancelled: 'danger',
  // templates
  submitting: 'info',
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  disabled: 'danger',
  // connections, contacts, steps, imports
  active: 'success',
  disconnected: 'neutral',
  opted_out: 'warning',
  invalid: 'danger',
  blocked: 'danger',
  sending: 'info',
  stopped: 'danger',
  processing: 'info',
  failed: 'danger',
  uploaded: 'neutral',
};

const STATUS_LABELS: Record<string, string> = {
  opted_out: 'Opted out',
  submitting: 'Submitting',
  pending: 'In review',
};

/** A status word shown the same way everywhere. */
export function StatusBadge({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
  return <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{label}</Badge>;
}
