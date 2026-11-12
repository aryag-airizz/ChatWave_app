import { describe, expect, it } from 'vitest';
import { expandSchedule, phaseSchema, zonedToUtc } from './schedule';

const base = { timezone: 'Asia/Kolkata', sendWindow: { start: '08:00', end: '20:30' }, templateIds: ['a', 'b'] };
const phase = (input: unknown) => phaseSchema.parse(input);

describe('zonedToUtc', () => {
  it('converts India time to UTC', () => {
    expect(zonedToUtc('2026-10-13', '10:30', 'Asia/Kolkata').toISOString()).toBe('2026-10-13T05:00:00.000Z');
  });
});

describe('expandSchedule', () => {
  it('expands weekly days and rotates templates', () => {
    const sends = expandSchedule(
      [phase({ recurrence: { kind: 'weekly', days: [2, 5] }, startDate: '2026-10-13', time: '10:30', endDate: '2026-10-23' })],
      base,
    );
    expect(sends.map((s) => s.localDate)).toEqual(['2026-10-13', '2026-10-16', '2026-10-20', '2026-10-23']);
    expect(sends.map((s) => s.templateId)).toEqual(['a', 'b', 'a', 'b']);
  });

  it('honours every N days and a send count', () => {
    const sends = expandSchedule(
      [phase({ recurrence: { kind: 'every_n_days', n: 2 }, startDate: '2026-11-24', time: '18:00', maxSends: 3 })],
      base,
    );
    expect(sends.map((s) => s.localDate)).toEqual(['2026-11-24', '2026-11-26', '2026-11-28']);
  });

  it('moves sends outside the window to the next window', () => {
    const [late] = expandSchedule([phase({ recurrence: { kind: 'once' }, startDate: '2026-10-13', time: '22:00' })], base);
    expect(late).toMatchObject({ localDate: '2026-10-14', localTime: '08:00', movedByWindow: true });
  });

  it('orders sends across phases', () => {
    const sends = expandSchedule(
      [
        phase({ recurrence: { kind: 'daily' }, startDate: '2026-12-01', time: '09:00', endDate: '2026-12-02' }),
        phase({ recurrence: { kind: 'once' }, startDate: '2026-11-01', time: '09:00' }),
      ],
      base,
    );
    expect(sends.map((s) => s.phaseIndex)).toEqual([1, 0, 0]);
  });

  it('requires an end for repeating phases', () => {
    expect(phaseSchema.safeParse({ recurrence: { kind: 'daily' }, startDate: '2026-12-01', time: '09:00' }).success).toBe(false);
  });
});
