'use client';

import { CONTACT_STATUSES, segmentRulesSchema, type SegmentCondition, type SegmentRules } from '@chatwave/contracts';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Segmented, Select } from '@/components/ui/form';
import { useCampaigns } from '@/features/campaigns/hooks';
import { formatNumber } from '@/lib/format';
import { useContactFields, useSegmentPreview, useTags } from './hooks';

const FIELD_LABELS: Record<SegmentCondition['field'], string> = {
  tag: 'Tag',
  status: 'Status',
  attribute: 'Contact field',
  last_reply: 'Last reply',
  campaign: 'Campaign',
};

const STATUS_LABEL = (status: string) => (status === 'opted_out' ? 'Opted out' : status.charAt(0).toUpperCase() + status.slice(1));

/** A sensible starting rule for each kind, so a new row is valid or one choice away from it. */
function blank(field: SegmentCondition['field']): SegmentCondition {
  switch (field) {
    case 'tag':
      return { field, op: 'has', tagId: '' };
    case 'status':
      return { field, op: 'is', value: 'active' };
    case 'attribute':
      return { field, key: '', op: 'equals', value: '' };
    case 'last_reply':
      return { field, op: 'within_days', days: 30 };
    case 'campaign':
      return { field, op: 'in', campaignId: '' };
  }
}

export const validRules = (rules: SegmentRules) => (segmentRulesSchema.safeParse(rules).success ? rules : null);

interface SegmentEditorProps {
  rules: SegmentRules;
  onChange: (rules: SegmentRules) => void;
}

/** Builds segment rules and shows how many contacts match as the rules change (CNT-05). */
export function SegmentEditor({ rules, onChange }: SegmentEditorProps) {
  const { data: tags } = useTags();
  const { data: fields } = useContactFields();
  const { data: campaigns } = useCampaigns();
  const { data: counts, isFetching } = useSegmentPreview(validRules(rules));

  const setCondition = (index: number, condition: SegmentCondition) => onChange({ ...rules, conditions: rules.conditions.map((c, i) => (i === index ? condition : c)) });
  const patch = (index: number, change: Record<string, unknown>) => setCondition(index, { ...rules.conditions[index]!, ...change } as SegmentCondition);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        Contacts who match
        <Segmented
          label="How rules combine"
          value={rules.match}
          onChange={(match) => onChange({ ...rules, match })}
          options={[
            { value: 'all', label: 'all rules' },
            { value: 'any', label: 'any rule' },
          ]}
        />
      </div>

      <ul className="space-y-2">
        {rules.conditions.map((condition, index) => (
          <li key={index} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
            <Select aria-label="Rule type" value={condition.field} onChange={(e) => setCondition(index, blank(e.target.value as SegmentCondition['field']))} className="h-9 w-40">
              {(Object.keys(FIELD_LABELS) as SegmentCondition['field'][]).map((field) => (
                <option key={field} value={field}>
                  {FIELD_LABELS[field]}
                </option>
              ))}
            </Select>

            {condition.field === 'tag' && (
              <>
                <Select aria-label="Condition" value={condition.op} onChange={(e) => patch(index, { op: e.target.value })} className="h-9 w-32">
                  <option value="has">has</option>
                  <option value="has_not">does not have</option>
                </Select>
                <Select aria-label="Tag" value={condition.tagId} onChange={(e) => patch(index, { tagId: e.target.value })} className="h-9 min-w-36 flex-1">
                  <option value="">Choose a tag…</option>
                  {tags?.map((tag) => (
                    <option key={tag.id} value={tag.id}>
                      {tag.name}
                    </option>
                  ))}
                </Select>
              </>
            )}

            {condition.field === 'status' && (
              <>
                <Select aria-label="Condition" value={condition.op} onChange={(e) => patch(index, { op: e.target.value })} className="h-9 w-32">
                  <option value="is">is</option>
                  <option value="is_not">is not</option>
                </Select>
                <Select aria-label="Status" value={condition.value} onChange={(e) => patch(index, { value: e.target.value })} className="h-9 min-w-36 flex-1">
                  {CONTACT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABEL(status)}
                    </option>
                  ))}
                </Select>
              </>
            )}

            {condition.field === 'attribute' && (
              <>
                <Select aria-label="Field" value={condition.key} onChange={(e) => patch(index, { key: e.target.value })} className="h-9 w-36">
                  <option value="">Choose a field…</option>
                  {fields?.attributes.map((key) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
                </Select>
                <Select aria-label="Condition" value={condition.op} onChange={(e) => patch(index, { op: e.target.value })} className="h-9 w-32">
                  <option value="equals">is</option>
                  <option value="contains">contains</option>
                  <option value="is_set">has a value</option>
                  <option value="is_not_set">is empty</option>
                </Select>
                {(condition.op === 'equals' || condition.op === 'contains') && (
                  <Input aria-label="Value" value={condition.value} onChange={(e) => patch(index, { value: e.target.value })} placeholder="Value" className="h-9 min-w-28 flex-1" />
                )}
              </>
            )}

            {condition.field === 'last_reply' && (
              <>
                <Select aria-label="Condition" value={condition.op} onChange={(e) => patch(index, { op: e.target.value })} className="h-9 w-44">
                  <option value="within_days">was in the last</option>
                  <option value="not_within_days">was not in the last</option>
                </Select>
                <Input aria-label="Days" type="number" min={1} max={365} value={condition.days} onChange={(e) => patch(index, { days: Math.max(1, Number(e.target.value) || 1) })} className="h-9 w-20" />
                <span className="text-sm text-muted">days</span>
              </>
            )}

            {condition.field === 'campaign' && (
              <>
                <Select aria-label="Condition" value={condition.op} onChange={(e) => patch(index, { op: e.target.value })} className="h-9 w-32">
                  <option value="in">was sent</option>
                  <option value="not_in">was not sent</option>
                </Select>
                <Select aria-label="Campaign" value={condition.campaignId} onChange={(e) => patch(index, { campaignId: e.target.value })} className="h-9 min-w-36 flex-1">
                  <option value="">Choose a campaign…</option>
                  {campaigns?.filter((c) => c.status !== 'draft').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </>
            )}

            <Button variant="ghost" size="icon" aria-label={`Remove rule ${index + 1}`} disabled={rules.conditions.length === 1} onClick={() => onChange({ ...rules, conditions: rules.conditions.filter((_, i) => i !== index) })} className="ml-auto">
              <Trash2 className="size-4" />
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" size="sm" disabled={rules.conditions.length >= 10} onClick={() => onChange({ ...rules, conditions: [...rules.conditions, blank('tag')] })}>
          <Plus className="size-4" aria-hidden />
          Add a rule
        </Button>
        <p className="text-sm text-muted" aria-live="polite">
          {!validRules(rules) ? (
            'Finish the rules to see how many contacts match.'
          ) : counts ? (
            <>
              <strong className="text-fg tabular-nums">{formatNumber(counts.eligible)}</strong> can be messaged
              {counts.total > counts.eligible && ` · ${formatNumber(counts.total - counts.eligible)} opted out or invalid`}
              {isFetching && ' …'}
            </>
          ) : (
            'Counting…'
          )}
        </p>
      </div>
    </div>
  );
}
