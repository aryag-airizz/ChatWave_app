'use client';

import {
  TEMPLATE_LANGUAGES,
  TEMPLATE_LIMITS,
  templateVariables,
  toTemplateName,
  validateTemplate,
  type TemplateButton,
  type TemplateDraft,
  type TemplateIssue,
} from '@chatwave/contracts';
import { Bold, Braces, Code, Italic, Plus, Strikethrough, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Callout } from '@/components/ui/feedback';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form';
import { ImageField } from '@/features/media/media-picker';
import { errorMessage } from '@/lib/api';
import type { Connection, MediaAsset, Template } from '@/lib/types';
import { useSaveTemplate, useSubmitTemplate } from './hooks';
import { PhonePreview } from './phone-preview';

const HEADER_OPTIONS = [
  { value: 'NONE', label: 'None' },
  { value: 'TEXT', label: 'Text' },
  { value: 'IMAGE', label: 'Image' },
] as const;

const BUTTON_LABELS: Record<TemplateButton['type'], string> = { QUICK_REPLY: 'Quick reply', URL: 'Visit website', PHONE_NUMBER: 'Call phone number' };

const FORMATS = [
  { icon: Bold, label: 'Bold', mark: '*' },
  { icon: Italic, label: 'Italic', mark: '_' },
  { icon: Strikethrough, label: 'Strikethrough', mark: '~' },
  { icon: Code, label: 'Monospace', mark: '```' },
];

function emptyDraft(connectionId: string): TemplateDraft {
  return { connectionId, name: '', language: 'en', category: 'MARKETING', header: { type: 'NONE' }, body: '', footer: 'Reply STOP to opt out', buttons: [], samples: {} };
}

function draftFrom(template: Template): TemplateDraft {
  return {
    connectionId: template.connectionId,
    name: template.name,
    language: template.language,
    category: template.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
    ...template.content,
  };
}

interface TemplateBuilderProps {
  connections: Connection[];
  /** An existing draft to edit; omit to start a new template. */
  template?: Template;
}

export function TemplateBuilder({ connections, template }: TemplateBuilderProps) {
  const router = useRouter();
  const [draft, setDraft] = useState<TemplateDraft>(() => (template ? draftFrom(template) : emptyDraft(connections[0]?.id ?? '')));
  const [headerMedia, setHeaderMedia] = useState<MediaAsset | null>(template?.headerMedia ?? null);
  const [variableName, setVariableName] = useState('');
  const [touched, setTouched] = useState(!!template);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const save = useSaveTemplate();
  const submit = useSubmitTemplate();

  const update = (patch: Partial<TemplateDraft>) => {
    setTouched(true);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const variables = useMemo(() => templateVariables(draft), [draft]);
  const issues = useMemo(() => validateTemplate(draft), [draft]);
  const errors = issues.filter((issue) => issue.level === 'error');
  const warnings = issues.filter((issue) => issue.level === 'warning');
  const errorFor = (field: TemplateIssue['field']) => (touched ? errors.find((issue) => issue.field === field)?.message : undefined);

  /** Wraps the selected body text in a formatting mark, or inserts text at the cursor. */
  const editBody = (before: string, after = before) => {
    const area = bodyRef.current;
    if (!area) return;
    const { selectionStart: start, selectionEnd: end, value } = area;
    update({ body: value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end) });
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(start + before.length, end + before.length);
    });
  };

  const insertVariable = () => {
    const positional = variables.length > 0 && variables.every((v) => /^\d+$/.test(v));
    const cleaned = variableName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const name = cleaned || (positional || variables.length === 0 ? String(variables.length + 1) : `variable_${variables.length + 1}`);
    editBody(`{{${name}}}`, '');
    setVariableName('');
  };

  const setButton = (index: number, patch: Partial<TemplateButton>) =>
    update({ buttons: draft.buttons.map((button, i) => (i === index ? ({ ...button, ...patch } as TemplateButton) : button)) });
  const addButton = (type: TemplateButton['type']) =>
    update({
      buttons: [...draft.buttons, type === 'URL' ? { type, text: '', url: 'https://' } : type === 'PHONE_NUMBER' ? { type, text: '', phone: '+91' } : { type, text: '' }],
    });

  const persist = async (thenSubmit: boolean) => {
    setTouched(true);
    try {
      const saved = await save.mutateAsync({ id: template?.id, draft });
      if (thenSubmit) {
        await submit.mutateAsync(saved.id);
        toast.success('Submitted to Meta for review');
      } else toast.success('Draft saved');
      router.push(thenSubmit ? `/templates/${saved.id}` : '/templates');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const busy = save.isPending || submit.isPending;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        {template?.status === 'rejected' && template.rejectionReason && (
          <Callout tone="danger" title="Meta rejected this template">
            {template.rejectionReason}. Edit it and submit again.
          </Callout>
        )}

        <Card>
          <CardHeader title="Basics" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Template name" hint="Lowercase letters, digits and underscores. Contacts never see it." error={errorFor('name')} className="sm:col-span-2">
              {(props) => <Input {...props} value={draft.name} onChange={(e) => update({ name: toTemplateName(e.target.value) })} placeholder="event_invite" maxLength={TEMPLATE_LIMITS.name} spellCheck={false} />}
            </Field>
            <Field label="WhatsApp number">
              {(props) => (
                <Select {...props} value={draft.connectionId} onChange={(e) => update({ connectionId: e.target.value })}>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Language">
              {(props) => (
                <Select {...props} value={draft.language} onChange={(e) => update({ language: e.target.value })}>
                  {TEMPLATE_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-[13px] font-medium">Category</p>
              <Segmented
                label="Category"
                value={draft.category}
                onChange={(category) => update({ category })}
                options={[
                  { value: 'MARKETING', label: 'Marketing' },
                  { value: 'UTILITY', label: 'Utility' },
                ]}
              />
              <p className="mt-1.5 text-[13px] text-muted">
                {draft.category === 'MARKETING' ? 'Promotions, invitations and announcements.' : 'Updates about something the contact already did, like a booking or an order.'}
              </p>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Message" />
          <CardBody className="space-y-5">
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Header</p>
              <Segmented
                label="Header type"
                value={draft.header.type}
                onChange={(type) => update({ header: type === 'TEXT' ? { type, text: '' } : type === 'IMAGE' ? { type, mediaAssetId: headerMedia?.id ?? null } : { type } })}
                options={HEADER_OPTIONS}
              />
              <div className="mt-3">
                {draft.header.type === 'TEXT' && (
                  <Field label="Header text" error={errorFor('header')}>
                    {(props) => <Input {...props} value={draft.header.type === 'TEXT' ? draft.header.text : ''} onChange={(e) => update({ header: { type: 'TEXT', text: e.target.value } })} maxLength={TEMPLATE_LIMITS.headerText} />}
                  </Field>
                )}
                {draft.header.type === 'IMAGE' && (
                  <div>
                    <ImageField
                      asset={headerMedia}
                      onChange={(asset) => {
                        setHeaderMedia(asset);
                        update({ header: { type: 'IMAGE', mediaAssetId: asset.id } });
                      }}
                    />
                    {errorFor('header') && <p className="mt-1.5 text-[13px] text-danger">{errorFor('header')}</p>}
                    <p className="mt-1.5 text-[13px] text-muted">Meta reviews this sample. You can send a different image with each campaign.</p>
                  </div>
                )}
              </div>
            </div>

            <Field label="Body" error={errorFor('body')} hint={`${draft.body.length} of ${TEMPLATE_LIMITS.body} characters`}>
              {(props) => (
                <div className="overflow-hidden rounded-lg border border-border-strong focus-within:border-primary focus-within:ring-4 focus-within:ring-[var(--ring)]">
                  <div className="flex flex-wrap items-center gap-1 border-b border-border bg-subtle px-1.5 py-1">
                    {FORMATS.map((format) => (
                      <button key={format.label} type="button" onClick={() => editBody(format.mark)} aria-label={format.label} title={format.label} className="rounded p-1.5 text-muted hover:bg-surface hover:text-fg">
                        <format.icon className="size-4" />
                      </button>
                    ))}
                    <span className="mx-1 h-5 w-px bg-border-strong" aria-hidden />
                    <input
                      value={variableName}
                      onChange={(e) => setVariableName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), insertVariable())}
                      placeholder="first_name"
                      aria-label="Variable name"
                      className="h-7 w-28 rounded border border-border bg-surface px-2 text-[13px] focus:outline-none"
                    />
                    <button type="button" onClick={insertVariable} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[13px] font-medium text-muted hover:bg-surface hover:text-fg">
                      <Braces className="size-3.5" aria-hidden />
                      Add variable
                    </button>
                  </div>
                  <Textarea
                    {...props}
                    ref={bodyRef}
                    value={draft.body}
                    onChange={(e) => update({ body: e.target.value })}
                    rows={6}
                    maxLength={TEMPLATE_LIMITS.body}
                    placeholder="Hi {{first_name}}, you're invited to {{event_name}} on {{event_date}}."
                    className="rounded-none border-0 outline-none focus:ring-0"
                  />
                </div>
              )}
            </Field>

            {variables.length > 0 && (
              <div>
                <p className="text-[13px] font-medium">Sample values</p>
                <p className="mb-2 text-[13px] text-muted">Meta needs an example for each variable to review the template.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {variables.map((variable) => (
                    <label key={variable} className="flex items-center gap-2">
                      <code className="w-32 shrink-0 truncate rounded bg-subtle px-2 py-1.5 font-mono text-[11px]" title={variable}>{`{{${variable}}}`}</code>
                      <Input value={draft.samples[variable] ?? ''} onChange={(e) => update({ samples: { ...draft.samples, [variable]: e.target.value } })} placeholder="Example" aria-label={`Sample for ${variable}`} />
                    </label>
                  ))}
                </div>
                {errorFor('samples') && <p className="mt-1.5 text-[13px] text-danger">{errorFor('samples')}</p>}
              </div>
            )}

            <Field label="Footer" optional error={errorFor('footer')} hint="Small grey text under the message.">
              {(props) => <Input {...props} value={draft.footer} onChange={(e) => update({ footer: e.target.value })} maxLength={TEMPLATE_LIMITS.footer} />}
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Buttons" description="Optional. Quick replies let contacts answer with one tap." />
          <CardBody className="space-y-3">
            {draft.buttons.map((button, index) => (
              <div key={index} className="rounded-lg border border-border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted">{BUTTON_LABELS[button.type]}</span>
                  <button type="button" onClick={() => update({ buttons: draft.buttons.filter((_, i) => i !== index) })} aria-label={`Remove button ${index + 1}`} className="rounded p-1 text-faint hover:bg-danger-soft hover:text-danger">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input value={button.text} onChange={(e) => setButton(index, { text: e.target.value })} placeholder="Button label" aria-label="Button label" maxLength={TEMPLATE_LIMITS.buttonText} />
                  {button.type === 'URL' && <Input value={button.url} onChange={(e) => setButton(index, { url: e.target.value })} placeholder="https://example.com" aria-label="Website address" />}
                  {button.type === 'PHONE_NUMBER' && <Input value={button.phone} onChange={(e) => setButton(index, { phone: e.target.value })} placeholder="+91 98470 12345" aria-label="Phone number" />}
                </div>
              </div>
            ))}
            {errorFor('buttons') && <p className="text-[13px] text-danger">{errorFor('buttons')}</p>}
            <div className="flex flex-wrap gap-2">
              {(Object.keys(BUTTON_LABELS) as TemplateButton['type'][]).map((type) => (
                <Button key={type} variant="secondary" size="sm" onClick={() => addButton(type)} disabled={draft.buttons.length >= TEMPLATE_LIMITS.buttons}>
                  <Plus className="size-4" aria-hidden />
                  {BUTTON_LABELS[type]}
                </Button>
              ))}
            </div>
          </CardBody>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={() => persist(false)} loading={save.isPending && !submit.isPending} disabled={busy || !draft.name || !draft.connectionId}>
            Save draft
          </Button>
          <Button onClick={() => persist(true)} loading={submit.isPending} disabled={busy || errors.length > 0}>
            Submit for approval
          </Button>
        </div>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6">
        <PhonePreview content={draft} headerImageUrl={headerMedia?.url} />
        {warnings.map((warning) => (
          <Callout key={warning.message} tone="warning">
            {warning.message}
          </Callout>
        ))}
        {touched && errors.length > 0 && (
          <Callout tone="info" title={`${errors.length} ${errors.length === 1 ? 'thing' : 'things'} to fix before submitting`}>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {errors.map((issue) => (
                <li key={issue.message}>{issue.message}</li>
              ))}
            </ul>
          </Callout>
        )}
      </aside>
    </div>
  );
}
