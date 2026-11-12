'use client';

import { resolveVariable, type CampaignMessage, type VariableSource } from '@chatwave/contracts';
import { ArrowDown, ArrowUp, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/button';
import { EmptyState, PageLoader } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/form';
import { useContactFields } from '@/features/contacts/hooks';
import { useMedia } from '@/features/media/hooks';
import { ImageField } from '@/features/media/media-picker';
import { useTemplates } from '@/features/templates/hooks';
import { TemplateBubble } from '@/features/templates/phone-preview';
import type { Template } from '@/lib/types';
import type { StepProps } from './types';

const STATIC = '__static__';
const PREVIEW_CONTACT = { name: 'Anil Kumar', phone: '+919847012345', attributes: {} };

/** A sensible first mapping, so most templates need no manual setup. */
function defaultSource(variable: string, template: Template, attributes: string[]): VariableSource {
  if (/^(name|first_name|full_name|customer_name)$/.test(variable)) return { source: 'field', value: 'name', fallback: 'there' };
  if (attributes.includes(variable)) return { source: 'field', value: `attr:${variable}`, fallback: '' };
  return { source: 'static', value: template.content.samples[variable] ?? '', fallback: '' };
}

interface MessageCardProps {
  message: CampaignMessage;
  template: Template;
  index: number;
  count: number;
  attributes: string[];
  onChange: (message: CampaignMessage) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}

function MessageCard({ message, template, index, count, attributes, onChange, onMove, onRemove }: MessageCardProps) {
  const { data: library } = useMedia();
  const image = (message.mediaAssetId && library?.find((asset) => asset.id === message.mediaAssetId)) || template.headerMedia;
  const setSource = (variable: string, source: VariableSource) => onChange({ ...message, variableMap: { ...message.variableMap, [variable]: source } });
  const previewValues = Object.fromEntries(
    template.variables.map((variable) => [variable, resolveVariable(message.variableMap[variable], PREVIEW_CONTACT) || template.content.samples[variable] || '']),
  );

  return (
    <li className="rounded-xl border border-border">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-fg">{index + 1}</span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{template.name}</p>
        <Button variant="ghost" size="icon" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" aria-label={`Remove ${template.name}`} onClick={onRemove}>
          <Trash2 className="size-4" />
        </Button>
      </div>
      <div className="grid gap-5 p-4 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-4">
          {template.content.header.type === 'IMAGE' && (
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Header image</p>
              <ImageField asset={image ?? null} onChange={(asset) => onChange({ ...message, mediaAssetId: asset.id })} />
            </div>
          )}
          {template.variables.length > 0 ? (
            <div>
              <p className="text-[13px] font-medium">Fill the variables</p>
              <p className="mb-2 text-[13px] text-muted">Use a contact field to personalise, or type the same text for everyone.</p>
              <div className="space-y-2">
                {template.variables.map((variable) => {
                  const source = message.variableMap[variable] ?? { source: 'static', value: '', fallback: '' };
                  const isField = source.source === 'field';
                  return (
                    <div key={variable} className="grid items-center gap-2 sm:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1fr)]">
                      <code className="truncate rounded bg-subtle px-2 py-1.5 font-mono text-xs" title={variable}>{`{{${variable}}}`}</code>
                      <Select
                        aria-label={`Source for ${variable}`}
                        value={isField ? source.value : STATIC}
                        onChange={(e) => setSource(variable, e.target.value === STATIC ? { source: 'static', value: '', fallback: '' } : { source: 'field', value: e.target.value, fallback: source.fallback })}
                        className="h-9"
                      >
                        <option value={STATIC}>Fixed text</option>
                        <optgroup label="Contact field">
                          <option value="name">Name</option>
                          <option value="phone">Phone number</option>
                          {attributes.map((key) => (
                            <option key={key} value={`attr:${key}`}>
                              {key}
                            </option>
                          ))}
                        </optgroup>
                      </Select>
                      <Input
                        aria-label={isField ? `Fallback for ${variable}` : `Text for ${variable}`}
                        placeholder={isField ? 'If empty, use…' : 'Text to send'}
                        value={isField ? source.fallback : source.value}
                        onChange={(e) => setSource(variable, isField ? { ...source, fallback: e.target.value } : { ...source, value: e.target.value })}
                        className="h-9"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            template.content.header.type !== 'IMAGE' && <p className="text-[13px] text-muted">This template has no variables. Everyone gets the same message.</p>
          )}
        </div>
        <div className="rounded-xl bg-chat-bg p-3">
          <TemplateBubble content={template.content} headerImageUrl={image?.url} values={previewValues} />
        </div>
      </div>
    </li>
  );
}

/** Step 3: approved templates, their variables and images, in the order they rotate (CMP-02, CMP-16). */
export function MessagesStep({ draft, onChange }: StepProps) {
  const { data: templates, isPending } = useTemplates({ status: 'approved', connectionId: draft.connectionId });
  const { data: fields } = useContactFields();
  const attributes = fields?.attributes ?? [];
  if (isPending) return <PageLoader />;

  const byId = new Map(templates?.map((t) => [t.id, t]));
  const available = (templates ?? []).filter((t) => !draft.messages.some((m) => m.templateId === t.id));
  const setMessages = (messages: CampaignMessage[]) => onChange({ messages });

  const add = (templateId: string) => {
    const template = byId.get(templateId);
    if (!template) return;
    setMessages([
      ...draft.messages,
      { templateId, mediaAssetId: null, variableMap: Object.fromEntries(template.variables.map((v) => [v, defaultSource(v, template, attributes)])) },
    ]);
  };
  const move = (index: number, delta: number) => {
    const next = [...draft.messages];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    setMessages(next);
  };

  if (!templates?.length)
    return (
      <EmptyState
        icon={MessageSquareText}
        title="No approved templates on this number"
        description="A campaign sends templates Meta has approved. Create one, wait for approval, then come back. Your progress is saved."
        action={
          <Link href="/templates/new" className={buttonClass()}>
            Create a template
          </Link>
        }
      />
    );

  return (
    <div className="space-y-4">
      {draft.messages.length > 1 && (
        <p className="rounded-lg bg-info-soft px-3.5 py-2.5 text-[13px] text-info-soft-fg">
          When the campaign sends more than once, it uses these templates in turn, so nobody gets the same message twice in a row.
        </p>
      )}
      <ol className="space-y-4">
        {draft.messages.map((message, index) => {
          const template = byId.get(message.templateId);
          if (!template)
            return (
              <li key={message.templateId} className="flex items-center justify-between rounded-xl border border-danger bg-danger-soft px-4 py-3 text-sm text-danger-soft-fg">
                This template is no longer approved or was deleted.
                <Button variant="danger-ghost" size="sm" onClick={() => setMessages(draft.messages.filter((_, i) => i !== index))}>
                  Remove
                </Button>
              </li>
            );
          return (
            <MessageCard
              key={message.templateId}
              message={message}
              template={template}
              index={index}
              count={draft.messages.length}
              attributes={attributes}
              onChange={(next) => setMessages(draft.messages.map((m, i) => (i === index ? next : m)))}
              onMove={(delta) => move(index, delta)}
              onRemove={() => setMessages(draft.messages.filter((_, i) => i !== index))}
            />
          );
        })}
      </ol>
      {available.length > 0 && (
        <div className="flex items-center gap-2">
          <Plus className="size-4 text-muted" aria-hidden />
          <Select value="" onChange={(e) => add(e.target.value)} aria-label="Add a template" className="max-w-sm">
            <option value="" disabled>
              {draft.messages.length === 0 ? 'Choose a template…' : 'Add another template…'}
            </option>
            {available.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} ({template.category.toLowerCase()}
                {template.content.header.type === 'IMAGE' ? ', image' : ''})
              </option>
            ))}
          </Select>
        </div>
      )}
    </div>
  );
}
