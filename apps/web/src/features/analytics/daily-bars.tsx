'use client';

import { useState } from 'react';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { formatCalendarDate, formatCompact, formatNumber } from '@/lib/format';
import type { Overview } from '@/lib/types';

type Day = Overview['series'][number];

const HEIGHT = 168;
const GRID_LINES = 4;

/** Rounds the axis maximum up to a tidy number so gridline labels read cleanly. */
function niceMax(value: number) {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 8, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

/**
 * Messages sent per day: one series, so one hue and no legend. Each bar has a
 * hover and keyboard tooltip, and the same figures are available as a table.
 */
export function DailyBars({ series }: { series: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = niceMax(Math.max(...series.map((d) => d.sent)));
  const day = active != null ? series[active] : null;

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button type="button" onClick={() => setAsTable((v) => !v)} className="text-[13px] font-medium text-muted underline-offset-2 hover:text-fg hover:underline">
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <Table>
          <thead>
            <tr>
              <Th>Day</Th>
              <Th className="text-right">Sent</Th>
              <Th className="text-right">Delivered</Th>
              <Th className="text-right">Read</Th>
              <Th className="text-right">Replies</Th>
            </tr>
          </thead>
          <tbody>
            {series.map((d) => (
              <Tr key={d.day}>
                <Td>{formatCalendarDate(d.day)}</Td>
                {[d.sent, d.delivered, d.read, d.replies].map((value, i) => (
                  <Td key={i} className="text-right tabular-nums">
                    {formatNumber(value)}
                  </Td>
                ))}
              </Tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <div className="relative" onMouseLeave={() => setActive(null)}>
          <div className="flex gap-2">
            <div className="flex w-8 shrink-0 flex-col justify-between text-right text-[11px] text-faint tabular-nums" style={{ height: HEIGHT }} aria-hidden>
              {Array.from({ length: GRID_LINES + 1 }, (_, i) => (
                <span key={i} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
                  {formatCompact((max / GRID_LINES) * (GRID_LINES - i))}
                </span>
              ))}
            </div>
            <div className="relative flex-1">
              <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
                {Array.from({ length: GRID_LINES + 1 }, (_, i) => (
                  <span key={i} className="h-px bg-border" />
                ))}
              </div>
              <ul className="relative flex items-end gap-[2px]" style={{ height: HEIGHT }} aria-label="Messages sent per day">
                {series.map((d, index) => (
                  <li key={d.day} className="flex h-full flex-1 items-end">
                    <button
                      type="button"
                      onMouseEnter={() => setActive(index)}
                      onFocus={() => setActive(index)}
                      onBlur={() => setActive(null)}
                      aria-label={`${formatCalendarDate(d.day)}: ${formatNumber(d.sent)} sent, ${formatNumber(d.delivered)} delivered, ${formatNumber(d.read)} read, ${formatNumber(d.replies)} replies`}
                      className="group flex h-full w-full items-end justify-center focus-visible:outline-offset-0"
                    >
                      <span
                        className="w-full max-w-9 rounded-t bg-primary opacity-85 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                        style={{ height: `${Math.max((d.sent / max) * 100, d.sent > 0 ? 1.5 : 0)}%` }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-2 flex justify-between pl-10 text-[11px] text-faint" aria-hidden>
            <span>{formatCalendarDate(series[0]!.day)}</span>
            <span>{formatCalendarDate(series[series.length - 1]!.day)}</span>
          </div>

          {day && active != null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 rounded-lg border border-border bg-surface p-3 text-[13px] shadow-pop"
              style={{ left: `clamp(5.5rem, calc(2.5rem + (100% - 2.5rem) * ${(active + 0.5) / series.length}), calc(100% - 5.5rem))` }}
            >
              <p className="mb-1.5 font-semibold">{formatCalendarDate(day.day)}</p>
              <dl className="space-y-0.5">
                {(['sent', 'delivered', 'read', 'replies'] as const).map((key) => (
                  <div key={key} className="flex justify-between gap-4">
                    <dt className="text-muted capitalize">{key}</dt>
                    <dd className="font-medium tabular-nums">{formatNumber(day[key])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
