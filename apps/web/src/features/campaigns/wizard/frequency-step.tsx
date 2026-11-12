'use client';

import { describeRecurrence, expandSchedule, phaseSchema, WEEKDAY_LABELS, type Phase, type Recurrence } from '@chatwave/contracts';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select } from '@/components/ui/form';
import { useTemplates } from '@/features/templates/hooks';
import { formatCalendarDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StepProps } from './types';

const KINDS: Array<{ value: Recurrence['kind']; label: string }> = [
  { value: 'now', label: 'As soon as I launch' },
  { value: 'once', label: 'Once, at a set time' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Weekly on chosen days' },
  { value: 'every_n_days', label: 'Every few days' },
];

const isoDate = (offsetDays: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toLocaleDateString('en-CA');
};

const newPhase = (kind: Recurrence['kind']): Phase => ({
  recurrence: kind === 'weekly' ? { kind, days: [2, 5] } : kind === 'every_n_days' ? { kind, n: 2 } : { kind },
  startDate: isoDate(kind === 'now' ? 0 : 1),
  time: '10:30',
  endDate: kind === 'now' || kind === 'once' ? null : isoDate(14),
  maxSends: null,
  templateIds: [],
});

export const phasesValid = (phases: Phase[]) => phases.length > 0 && phases.every((phase) => phaseSchema.safeParse(phase).success);

function PhaseCard({ phase, index, removable, onChange, onRemove }: { phase: Phase; index: number; removable: boolean; onChange: (phase: Phase) => void; onRemove: () => void }) {
  const { recurrence } = phase;
  const repeats = recurrence.kind !== 'now' && recurrence.kind !== 'once';
  const endMode = phase.maxSends != null ? 'count' : 'date';
  const problem = phaseSchema.safeParse(phase).error?.issues[0]?.message;

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">{removable || index > 0 ? `Phase ${index + 1}` : 'Schedule'}</p>
        {removable && (
          <Button variant="ghost" size="icon" aria-label={`Remove phase ${index + 1}`} onClick={onRemove}>
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How often" className="sm:col-span-2">
          {(props) => (
            <Select {...props} value={recurrence.kind} onChange={(e) => onChange({ ...newPhase(e.target.value as Recurrence['kind']), time: phase.time, templateIds: phase.templateIds })}>
              {KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {recurrence.kind !== 'now' && (
          <>
            <Field label={repeats ? 'Starts on' : 'Date'}>{(props) => <Input {...props} type="date" value={phase.startDate} onChange={(e) => onChange({ ...phase, startDate: e.target.value })} />}</Field>
            <Field label="Time">{(props) => <Input {...props} type="time" value={phase.time} onChange={(e) => onChange({ ...phase, time: e.target.value })} />}</Field>
          </>
        )}

        {recurrence.kind === 'weekly' && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[13px] font-medium">On these days</legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_LABELS.map((label, day) => {
                const checked = recurrence.days.includes(day);
                return (
                  <label key={label} className={cn('flex h-9 w-12 cursor-pointer items-center justify-center rounded-lg border text-[13px] font-medium', checked ? 'border-primary bg-primary text-primary-fg' : 'border-border-strong hover:bg-subtle')}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => onChange({ ...phase, recurrence: { kind: 'weekly', days: checked ? recurrence.days.filter((d) => d !== day) : [...recurrence.days, day].sort() } })}
                    />
                    {label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {recurrence.kind === 'every_n_days' && (
          <Field label="Days between sends">
            {(props) => <Input {...props} type="number" min={2} max={30} value={recurrence.n} onChange={(e) => onChange({ ...phase, recurrence: { kind: 'every_n_days', n: Number(e.target.value) || 2 } })} />}
          </Field>
        )}

        {repeats && (
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-[13px] font-medium">Ends</p>
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="How the phase ends"
                value={endMode}
                onChange={(mode) => onChange(mode === 'count' ? { ...phase, endDate: null, maxSends: 4 } : { ...phase, maxSends: null, endDate: isoDate(14) })}
                options={[
                  { value: 'date', label: 'On a date' },
                  { value: 'count', label: 'After a number of sends' },
                ]}
              />
              {endMode === 'date' ? (
                <Input type="date" aria-label="End date" value={phase.endDate ?? ''} min={phase.startDate} onChange={(e) => onChange({ ...phase, endDate: e.target.value || null })} className="w-44" />
              ) : (
                <Input type="number" aria-label="Number of sends" min={1} max={200} value={phase.maxSends ?? 1} onChange={(e) => onChange({ ...phase, maxSends: Number(e.target.value) || 1 })} className="w-24" />
              )}
            </div>
          </div>
        )}
      </div>
      {problem && <p className="mt-3 text-[13px] text-danger">{problem}</p>}
    </li>
  );
}

/** Step 4: when the campaign sends, as one or more phases (CMP-15). */
export function FrequencyStep({ draft, onChange }: StepProps) {
  const { data: templates } = useTemplates({ status: 'approved', connectionId: draft.connectionId });
  const names = useMemo(() => new Map(templates?.map((t) => [t.id, t.name])), [templates]);
  const setPhases = (phases: Phase[]) => onChange({ phases });

  const sends = useMemo(
    () =>
      phasesValid(draft.phases)
        ? expandSchedule(draft.phases, { timezone: draft.timezone, sendWindow: draft.sendWindow, templateIds: draft.messages.map((m) => m.templateId) })
        : [],
    [draft.phases, draft.timezone, draft.sendWindow, draft.messages],
  );

  if (draft.phases.length === 0)
    return (
      <div>
        <p className="mb-3 text-sm text-muted">Choose how this campaign sends. You can add more phases afterwards, for example weekly at first and then every two days.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { kind: 'now' as const, title: 'Send now', description: 'One broadcast as soon as you launch' },
            { kind: 'once' as const, title: 'Schedule once', description: 'One broadcast at a date and time' },
            { kind: 'weekly' as const, title: 'Repeat', description: 'A series: daily, weekly or every few days' },
          ].map((option) => (
            <button key={option.kind} type="button" onClick={() => setPhases([newPhase(option.kind)])} className="rounded-xl border-2 border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary-soft">
              <CalendarClock className="size-5 text-muted" aria-hidden />
              <p className="mt-2 text-sm font-semibold">{option.title}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-muted">{option.description}</p>
            </button>
          ))}
        </div>
      </div>
    );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-4">
        <ol className="space-y-4">
          {draft.phases.map((phase, index) => (
            <PhaseCard
              key={index}
              phase={phase}
              index={index}
              removable={draft.phases.length > 1}
              onChange={(next) => setPhases(draft.phases.map((p, i) => (i === index ? next : p)))}
              onRemove={() => setPhases(draft.phases.filter((_, i) => i !== index))}
            />
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPhases([...draft.phases, newPhase('weekly')])}>
            <Plus className="size-4" aria-hidden />
            Add a phase
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setPhases([])}>
            Start over
          </Button>
        </div>
      </div>

      <aside className="rounded-xl bg-subtle p-4" aria-live="polite">
        <p className="text-sm font-semibold">
          {sends.length} {sends.length === 1 ? 'send' : 'sends'}
        </p>
        <p className="mb-3 text-xs text-muted">{draft.phases.length === 1 ? describeRecurrence(draft.phases[0]!) : `${draft.phases.length} phases`}</p>
        <ol className="max-h-80 space-y-2 overflow-y-auto text-[13px]">
          {sends.map((send, index) => (
            <li key={index} className="flex gap-2.5">
              <span className="w-5 shrink-0 text-right text-faint tabular-nums">{index + 1}</span>
              <span className="min-w-0">
                <span className="block font-medium">
                  {draft.phases[send.phaseIndex]?.recurrence.kind === 'now' && !send.movedByWindow ? 'At launch' : `${formatCalendarDate(send.localDate)}, ${send.localTime}`}
                </span>
                {send.templateId && <span className="block truncate text-xs text-muted">{names.get(send.templateId) ?? 'Template'}</span>}
                {send.movedByWindow && <span className="block text-xs text-warning-soft-fg">Moved into the send window</span>}
              </span>
            </li>
          ))}
        </ol>
        {sends.length === 0 && <p className="text-[13px] text-muted">Finish the schedule to see the dates.</p>}
      </aside>
    </div>
  );
}
