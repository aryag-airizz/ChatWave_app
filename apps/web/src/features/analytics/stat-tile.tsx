import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface StatTileProps {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
}

/** A headline number with its label. Values stay in text colours, never a series colour. */
export function StatTile({ label, value, detail, className }: StatTileProps) {
  return (
    <div className={cn('rounded-xl border border-border bg-surface p-4 shadow-card', className)}>
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted">{detail}</p>}
    </div>
  );
}
