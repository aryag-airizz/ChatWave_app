'use client';

import { ALERT_TRIGGER_LABELS, ALERT_TRIGGERS, alertRuleSchema, type AlertRuleInput, type AlertTrigger } from '@chatwave/contracts';
import { BellRing, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Callout, EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { useCampaigns } from '@/features/campaigns/hooks';
import { useAlertRules, useDeleteAlertRule, useSaveAlertRule } from '@/features/notifications/hooks';
import { useSession } from '@/features/session/session';
import { useMembers } from '@/features/team/hooks';
import { errorMessage } from '@/lib/api';
import type { AlertRule } from '@/lib/types';
import { cn } from '@/lib/utils';

const emptyRule = (userId: string): AlertRuleInput => ({ name: '', trigger: 'any_reply', match: '', campaignId: null, recipientIds: [userId], throttleMinutes: 30, enabled: true });

function describe(rule: AlertRule, campaignName: (id: string | null) => string) {
  switch (rule.trigger) {
    case 'any_reply':
      return 'Any reply from a contact';
    case 'keyword':
      return `Replies containing “${rule.match}”`;
    case 'button':
      return rule.match ? `Taps on the “${rule.match}” button` : 'Any button tap';
    case 'campaign_reply':
      return `Replies to ${campaignName(rule.campaignId)}`;
  }
}

function RuleDialog({ rule, onClose }: { rule: AlertRule | null; onClose: () => void }) {
  const { user } = useSession();
  const { data: team } = useMembers();
  const { data: campaigns } = useCampaigns();
  const save = useSaveAlertRule();
  const [draft, setDraft] = useState<AlertRuleInput>(() => (rule ? { ...rule } : emptyRule(user.id)));
  const [submitted, setSubmitted] = useState(false);
  const set = (patch: Partial<AlertRuleInput>) => setDraft((current) => ({ ...current, ...patch }));

  const parsed = alertRuleSchema.safeParse(draft);
  const problem = (field: string) => (submitted && !parsed.success ? parsed.error.issues.find((i) => i.path[0] === field)?.message : undefined);
  const toggleRecipient = (id: string) => set({ recipientIds: draft.recipientIds.includes(id) ? draft.recipientIds.filter((r) => r !== id) : [...draft.recipientIds, id] });

  const submit = () => {
    setSubmitted(true);
    if (!parsed.success) return;
    save.mutate({ id: rule?.id, input: parsed.data }, { onSuccess: () => (toast.success(rule ? 'Alert updated' : 'Alert created'), onClose()) });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={rule ? 'Edit alert' : 'New alert'}
      description="Alerts appear under the bell for the people you choose."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            {rule ? 'Save changes' : 'Create alert'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.error && <Callout tone="danger">{errorMessage(save.error)}</Callout>}
        <Field label="Name" error={problem('name')}>
          {(props) => <Input {...props} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Price questions" />}
        </Field>
        <Field label="Alert on">
          {(props) => (
            <Select {...props} value={draft.trigger} onChange={(e) => set({ trigger: e.target.value as AlertTrigger, match: '', campaignId: null })}>
              {ALERT_TRIGGERS.map((trigger) => (
                <option key={trigger} value={trigger}>
                  {ALERT_TRIGGER_LABELS[trigger]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {draft.trigger === 'keyword' && (
          <Field label="Word or phrase" hint="Capital letters do not matter." error={problem('match')}>
            {(props) => <Input {...props} value={draft.match} onChange={(e) => set({ match: e.target.value })} placeholder="price" />}
          </Field>
        )}
        {draft.trigger === 'button' && (
          <Field label="Button label" optional hint="Leave empty to alert on every button tap.">
            {(props) => <Input {...props} value={draft.match} onChange={(e) => set({ match: e.target.value })} placeholder="I'm interested" />}
          </Field>
        )}
        {draft.trigger === 'campaign_reply' && (
          <Field label="Campaign" error={problem('campaignId')}>
            {(props) => (
              <Select {...props} value={draft.campaignId ?? ''} onChange={(e) => set({ campaignId: e.target.value || null })}>
                <option value="">Choose a campaign…</option>
                {campaigns?.filter((c) => c.status !== 'draft').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Tell</legend>
          <div className="flex flex-wrap gap-2">
            {team?.members.map((member) => {
              const checked = draft.recipientIds.includes(member.userId);
              return (
                <label key={member.userId} className={cn('inline-flex cursor-pointer items-center rounded-full border px-3 py-1.5 text-sm', checked ? 'border-primary bg-primary-soft text-primary-soft-fg' : 'border-border-strong hover:bg-subtle')}>
                  <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleRecipient(member.userId)} />
                  {member.name}
                </label>
              );
            })}
          </div>
          {problem('recipientIds') && <p className="mt-1.5 text-[13px] text-danger">{problem('recipientIds')}</p>}
        </fieldset>
        <Field label="Quiet period per contact" hint="After an alert about a contact, wait this many minutes before alerting about them again. Use 0 to alert every time.">
          {(props) => <Input {...props} type="number" min={0} max={1440} value={draft.throttleMinutes} onChange={(e) => set({ throttleMinutes: Math.max(0, Number(e.target.value) || 0) })} className="w-28" />}
        </Field>
      </div>
    </Dialog>
  );
}

export default function AlertsPage() {
  const { can } = useSession();
  const { data, error, isPending, refetch } = useAlertRules();
  const { data: team } = useMembers();
  const { data: campaigns } = useCampaigns();
  const save = useSaveAlertRule();
  const remove = useDeleteAlertRule();
  const [editing, setEditing] = useState<AlertRule | 'new' | null>(null);
  const canManage = can('members.manage');
  const onError = (e: unknown) => void toast.error(errorMessage(e));

  const nameOf = (userId: string) => team?.members.find((m) => m.userId === userId)?.name ?? 'Former member';
  const campaignName = (id: string | null) => `“${campaigns?.find((c) => c.id === id)?.name ?? 'a deleted campaign'}”`;
  const newButton = canManage && (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-4" aria-hidden />
      New alert
    </Button>
  );

  return (
    <>
      <PageHeader title="Alerts" description="Tell the right teammates when a contact replies, so no reply waits unseen." actions={data && data.length > 0 ? newButton : undefined} />
      {isPending ? (
        <PageLoader />
      ) : error ? (
        <ErrorState error={error} retry={refetch} />
      ) : data.length === 0 ? (
        <Card>
          <EmptyState icon={BellRing} title="No alerts yet" description="Create an alert for any reply, a word like “price”, a button tap, or replies to one campaign." action={newButton} />
        </Card>
      ) : (
        <Card>
          <ul>
            {data.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-5 py-4 last:border-b-0">
                <div className="min-w-0 flex-1 basis-64">
                  <button type="button" disabled={!canManage} onClick={() => setEditing(rule)} className="text-left text-sm font-medium enabled:hover:text-primary enabled:hover:underline">
                    {rule.name}
                  </button>
                  <p className="text-[13px] text-muted">
                    {describe(rule, campaignName)} → {rule.recipientIds.map(nameOf).join(', ')}
                    {rule.throttleMinutes > 0 && ` · at most once per contact every ${rule.throttleMinutes} min`}
                  </p>
                </div>
                {canManage && (
                  <div className="flex items-center gap-3">
                    <Switch label={rule.enabled ? 'On' : 'Off'} checked={rule.enabled} onChange={(enabled) => save.mutate({ id: rule.id, input: { ...rule, enabled } }, { onError })} />
                    <Button variant="ghost" size="icon" aria-label={`Delete ${rule.name}`} title="Delete" onClick={() => window.confirm(`Delete the alert “${rule.name}”?`) && remove.mutate(rule.id, { onError })}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {editing && <RuleDialog rule={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
