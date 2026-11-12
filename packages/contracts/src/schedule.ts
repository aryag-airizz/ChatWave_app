import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');
const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time');

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const MAX_SENDS_PER_CAMPAIGN = 200;

export const recurrenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('now') }),
  z.object({ kind: z.literal('once') }),
  z.object({ kind: z.literal('daily') }),
  z.object({
    kind: z.literal('weekly'),
    days: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one day'),
  }),
  z.object({ kind: z.literal('every_n_days'), n: z.number().int().min(2).max(30) }),
]);
export type Recurrence = z.infer<typeof recurrenceSchema>;

export const phaseSchema = z
  .object({
    recurrence: recurrenceSchema,
    startDate: dateString,
    time: timeString,
    endDate: dateString.nullable().default(null),
    maxSends: z.number().int().min(1).max(MAX_SENDS_PER_CAMPAIGN).nullable().default(null),
    /** Templates used in turn on each send of this phase. Empty means all campaign messages. */
    templateIds: z.array(z.string().uuid()).default([]),
  })
  .superRefine((phase, ctx) => {
    const repeats = phase.recurrence.kind !== 'now' && phase.recurrence.kind !== 'once';
    if (repeats && !phase.endDate && !phase.maxSends)
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Set an end date or a number of sends.' });
    if (phase.endDate && phase.endDate < phase.startDate)
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date is before the start date.' });
  });
export type Phase = z.infer<typeof phaseSchema>;

export const sendWindowSchema = z
  .object({ start: timeString.default('08:00'), end: timeString.default('20:30') })
  .refine((w) => w.start < w.end, { message: 'The window must end after it starts.', path: ['end'] });
export type SendWindow = z.infer<typeof sendWindowSchema>;

export interface ScheduledSend {
  phaseIndex: number;
  /** UTC instant, ISO 8601. */
  at: string;
  localDate: string;
  localTime: string;
  templateId: string | null;
  /** True when the send window moved this send from the time the user chose. */
  movedByWindow: boolean;
}

const DAY_MS = 86_400_000;

function tzOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant of a wall-clock date and time in a time zone. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let utc = wall - tzOffsetMs(wall, timeZone);
  // Second pass settles dates next to a daylight-saving change.
  utc = wall - tzOffsetMs(utc, timeZone);
  return new Date(utc);
}

/** Wall-clock date and time of an instant in a time zone. */
export function utcToZoned(instant: Date, timeZone: string): { date: string; time: string } {
  const local = new Date(instant.getTime() + tzOffsetMs(instant.getTime(), timeZone));
  const iso = local.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Calendar dates a phase sends on, before the send window is applied. */
function phaseDates(phase: Phase, today: string): string[] {
  const { recurrence } = phase;
  if (recurrence.kind === 'now') return [today];
  if (recurrence.kind === 'once') return [phase.startDate];

  const start = toDay(phase.startDate);
  const limit = phase.maxSends ?? MAX_SENDS_PER_CAMPAIGN;
  // Without an end date the send count bounds the phase; scan up to two years.
  const end = phase.endDate ? toDay(phase.endDate) : start + 730 * DAY_MS;
  const dates: string[] = [];
  for (let day = start; day <= end && dates.length < limit; day += DAY_MS) {
    const offset = Math.round((day - start) / DAY_MS);
    const due =
      recurrence.kind === 'daily' ||
      (recurrence.kind === 'weekly' && recurrence.days.includes(new Date(day).getUTCDay())) ||
      (recurrence.kind === 'every_n_days' && offset % recurrence.n === 0);
    if (due) dates.push(fromDay(day));
  }
  return dates;
}

/** Moves a send that falls outside the daily window to the next window (CMP-04). */
function applyWindow(date: string, time: string, window: SendWindow) {
  if (time < window.start) return { date, time: window.start, moved: true };
  if (time > window.end) return { date: fromDay(toDay(date) + DAY_MS), time: window.start, moved: true };
  return { date, time, moved: false };
}

export interface ExpandOptions {
  timezone: string;
  sendWindow: SendWindow;
  /** The campaign's ordered template list, used by phases without their own. */
  templateIds: string[];
  now?: Date;
}

/**
 * Expands frequency phases into the dated list of sends shown on the review
 * screen and stored as campaign steps (CMP-15), rotating templates within each
 * phase so contacts do not get the same message twice in a row (CMP-16).
 */
export function expandSchedule(phases: Phase[], options: ExpandOptions): ScheduledSend[] {
  const now = options.now ?? new Date();
  const today = utcToZoned(now, options.timezone);
  const sends: ScheduledSend[] = [];

  phases.forEach((phase, phaseIndex) => {
    const rotation = phase.templateIds.length > 0 ? phase.templateIds : options.templateIds;
    phaseDates(phase, today.date).forEach((date, sendIndex) => {
      const templateId = rotation.length > 0 ? rotation[sendIndex % rotation.length]! : null;
      if (phase.recurrence.kind === 'now') {
        const slot = applyWindow(today.date, today.time, options.sendWindow);
        sends.push({
          phaseIndex,
          at: (slot.moved ? zonedToUtc(slot.date, slot.time, options.timezone) : now).toISOString(),
          localDate: slot.date,
          localTime: slot.time,
          templateId,
          movedByWindow: slot.moved,
        });
        return;
      }
      const slot = applyWindow(date, phase.time, options.sendWindow);
      sends.push({
        phaseIndex,
        at: zonedToUtc(slot.date, slot.time, options.timezone).toISOString(),
        localDate: slot.date,
        localTime: slot.time,
        templateId,
        movedByWindow: slot.moved,
      });
    });
  });

  return sends.sort((a, b) => a.at.localeCompare(b.at)).slice(0, MAX_SENDS_PER_CAMPAIGN);
}

export function describeRecurrence(phase: Phase): string {
  const r = phase.recurrence;
  const until = phase.endDate ? ` until ${phase.endDate}` : phase.maxSends ? `, ${phase.maxSends} sends` : '';
  switch (r.kind) {
    case 'now':
      return 'Send at launch';
    case 'once':
      return `Once on ${phase.startDate} at ${phase.time}`;
    case 'daily':
      return `Every day at ${phase.time} from ${phase.startDate}${until}`;
    case 'weekly':
      return `Every ${[...r.days].sort().map((d) => WEEKDAY_LABELS[d]).join(' and ')} at ${phase.time} from ${phase.startDate}${until}`;
    case 'every_n_days':
      return `Every ${r.n} days at ${phase.time} from ${phase.startDate}${until}`;
  }
}
