'use client';

import { ShieldCheck } from 'lucide-react';
import { Field, Input, Switch } from '@/components/ui/form';
import type { StepProps } from './types';

/** Step 5: what happens when contacts reply, and how often one contact may be messaged. */
export function RulesStep({ draft, onChange }: StepProps) {
  const setRule = (patch: Partial<typeof draft.rules>) => onChange({ rules: { ...draft.rules, ...patch } });
  return (
    <div className="max-w-xl space-y-6">
      <Switch
        label="Stop when a contact replies"
        description="Someone who replies gets no more messages from this campaign, so your team can take over the conversation in the inbox."
        checked={draft.rules.stopOnReply}
        onChange={(stopOnReply) => setRule({ stopOnReply })}
      />
      <Field label="Marketing messages per contact per day" hint="Counts every campaign on this number. Extra sends to the same person on the same day are skipped.">
        {(props) => (
          <Input {...props} type="number" min={1} max={10} value={draft.rules.perContactDailyCap} onChange={(e) => setRule({ perContactDailyCap: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} className="w-24" />
        )}
      </Field>
      <div className="flex gap-3 rounded-lg bg-subtle px-4 py-3.5 text-[13px] leading-relaxed">
        <ShieldCheck className="mt-0.5 size-[18px] shrink-0 text-primary" aria-hidden />
        <div>
          <p className="font-semibold">Opt-outs are always honoured</p>
          <p className="text-muted">A contact who replies STOP is removed from every campaign and never messaged again. Numbers that are not on WhatsApp are marked invalid automatically.</p>
        </div>
      </div>
    </div>
  );
}
