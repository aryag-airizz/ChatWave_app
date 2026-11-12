'use client';

import { Field, Input, Select } from '@/components/ui/form';
import { TIMEZONES } from '@/lib/timezones';
import type { Connection } from '@/lib/types';

export interface BasicsValue {
  name: string;
  connectionId: string;
  timezone: string;
  sendWindow: { start: string; end: string };
}

interface BasicsFieldsProps {
  value: BasicsValue;
  onChange: (patch: Partial<BasicsValue>) => void;
  connections: Connection[];
}

/** Step 1: name, number, time zone and the daily send window. */
export function BasicsFields({ value, onChange, connections }: BasicsFieldsProps) {
  const windowInvalid = value.sendWindow.start >= value.sendWindow.end;
  return (
    <div className="space-y-5">
      <Field label="Campaign name" hint="Only your team sees this.">
        {(props) => <Input {...props} value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Kochi Expo invitations" autoFocus />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Send from">
          {(props) => (
            <Select {...props} value={value.connectionId} onChange={(e) => onChange({ connectionId: e.target.value })}>
              {connections.map((c) => (
                <option key={c.id} value={c.id} disabled={c.status !== 'active'}>
                  {c.label}
                  {c.displayPhone ? ` (${c.displayPhone})` : ''}
                  {c.status !== 'active' ? ' – not active' : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Time zone">
          {(props) => (
            <Select {...props} value={value.timezone} onChange={(e) => onChange({ timezone: e.target.value })}>
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend className="text-[13px] font-medium">Daily send window</legend>
        <p className="mb-2 text-[13px] text-muted">Messages only go out between these times. A send scheduled outside the window waits for the next one.</p>
        <div className="flex items-center gap-2">
          <Input type="time" aria-label="Window opens" value={value.sendWindow.start} onChange={(e) => onChange({ sendWindow: { ...value.sendWindow, start: e.target.value } })} className="w-32" />
          <span className="text-sm text-muted">to</span>
          <Input type="time" aria-label="Window closes" value={value.sendWindow.end} onChange={(e) => onChange({ sendWindow: { ...value.sendWindow, end: e.target.value } })} className="w-32" aria-invalid={windowInvalid} />
        </div>
        {windowInvalid && <p className="mt-1.5 text-[13px] text-danger">The window must close after it opens.</p>}
      </fieldset>
    </div>
  );
}

export const basicsValid = (value: BasicsValue) => value.name.trim().length >= 2 && !!value.connectionId && value.sendWindow.start < value.sendWindow.end;
