import { extractVariables, parameterFormat, templateVariables, type TemplateButton, type TemplateContent } from '@chatwave/contracts';
import type { MetaTemplate, MetaTemplateComponent } from '../../kernel/meta-graph/meta.types';

type Format = 'positional' | 'named';

const tidy = (text: string) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, '{{$1}}').trim();

/** Positional variables are supplied in numeric order, named ones in order of appearance. */
function ordered(variables: string[], format: Format) {
  return format === 'positional' ? [...variables].sort((a, b) => Number(a) - Number(b)) : variables;
}

function example(kind: 'header' | 'body', variables: string[], samples: Record<string, string>, format: Format) {
  if (variables.length === 0) return undefined;
  const values = ordered(variables, format);
  if (format === 'named')
    return { [`${kind}_text_named_params`]: values.map((v) => ({ param_name: v, example: samples[v] ?? '' })) };
  const list = values.map((v) => samples[v] ?? '');
  return kind === 'header' ? { header_text: list } : { body_text: [list] };
}

/** Builds the components Meta expects when a template is submitted for review (PRD 9.4). */
export function toMetaComponents(content: TemplateContent, headerHandle: string | null): MetaTemplateComponent[] {
  const format = parameterFormat(templateVariables(content));
  const components: MetaTemplateComponent[] = [];

  if (content.header.type === 'TEXT') {
    const text = tidy(content.header.text);
    components.push({ type: 'HEADER', format: 'TEXT', text, example: example('header', extractVariables(text), content.samples, format) });
  } else if (content.header.type === 'IMAGE') {
    components.push({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [headerHandle ?? ''] } });
  }

  const body = tidy(content.body);
  components.push({ type: 'BODY', text: body, example: example('body', extractVariables(body), content.samples, format) });
  if (content.footer.trim()) components.push({ type: 'FOOTER', text: content.footer.trim() });
  if (content.buttons.length > 0)
    components.push({
      type: 'BUTTONS',
      buttons: content.buttons.map((button) =>
        button.type === 'URL'
          ? { type: 'URL', text: button.text, url: button.url }
          : button.type === 'PHONE_NUMBER'
            ? { type: 'PHONE_NUMBER', text: button.text, phone_number: button.phone.replace(/[\s-]/g, '') }
            : { type: 'QUICK_REPLY', text: button.text },
      ),
    });
  return components;
}

/** Converts a template that already exists at Meta into ChatWave's content shape (TPL-06). */
export function fromMetaTemplate(meta: MetaTemplate): TemplateContent {
  const find = (type: MetaTemplateComponent['type']) => meta.components.find((c) => c.type === type);
  const header = find('HEADER');
  const body = find('BODY');
  const samples: Record<string, string> = {};

  const collect = (component: MetaTemplateComponent | undefined, kind: 'header' | 'body') => {
    const ex = component?.example as Record<string, unknown> | undefined;
    if (!component?.text || !ex) return;
    const named = ex[`${kind}_text_named_params`] as Array<{ param_name: string; example: string }> | undefined;
    named?.forEach((p) => (samples[p.param_name] = p.example));
    const raw = ex[`${kind}_text`] as string[] | string[][] | undefined;
    const positional = kind === 'body' ? (raw as string[][] | undefined)?.[0] : (raw as string[] | undefined);
    positional?.forEach((value, index) => (samples[String(index + 1)] = value));
  };
  collect(header, 'header');
  collect(body, 'body');

  return {
    header:
      header?.format === 'TEXT'
        ? { type: 'TEXT', text: header.text ?? '' }
        : header?.format === 'IMAGE'
          ? { type: 'IMAGE', mediaAssetId: null }
          : { type: 'NONE' },
    body: body?.text ?? '',
    footer: find('FOOTER')?.text ?? '',
    buttons: (find('BUTTONS')?.buttons ?? []).flatMap((b): TemplateButton[] =>
      b.type === 'URL'
        ? [{ type: 'URL', text: b.text, url: b.url ?? '' }]
        : b.type === 'PHONE_NUMBER'
          ? [{ type: 'PHONE_NUMBER', text: b.text, phone: b.phone_number ?? '' }]
          : b.type === 'QUICK_REPLY'
            ? [{ type: 'QUICK_REPLY', text: b.text }]
            : [],
    ),
    samples,
  };
}

export const META_STATUS: Record<string, 'pending' | 'approved' | 'rejected' | 'paused' | 'disabled'> = {
  PENDING: 'pending',
  IN_APPEAL: 'pending',
  APPROVED: 'approved',
  REINSTATED: 'approved',
  FLAGGED: 'approved',
  REJECTED: 'rejected',
  PAUSED: 'paused',
  DISABLED: 'disabled',
  PENDING_DELETION: 'disabled',
};

export class MissingVariableError extends Error {
  constructor(readonly variable: string) {
    super(`No value for {{${variable}}}`);
  }
}

/** Builds the `template` message Meta expects at send time. */
export function buildTemplateMessage(
  template: { name: string; language: string; content: TemplateContent },
  values: Record<string, string>,
  headerMediaId: string | null,
) {
  const { content } = template;
  const format = parameterFormat(templateVariables(content));
  const param = (variable: string) => {
    const text = values[variable]?.trim();
    if (!text) throw new MissingVariableError(variable);
    return format === 'named' ? { type: 'text', parameter_name: variable, text } : { type: 'text', text };
  };
  const components: Array<Record<string, unknown>> = [];

  if (content.header.type === 'IMAGE') {
    if (!headerMediaId) throw new Error('This template needs a header image');
    components.push({ type: 'header', parameters: [{ type: 'image', image: { id: headerMediaId } }] });
  } else if (content.header.type === 'TEXT') {
    const headerVars = extractVariables(content.header.text);
    if (headerVars.length > 0) components.push({ type: 'header', parameters: headerVars.map(param) });
  }
  const bodyVars = ordered(extractVariables(content.body), format);
  if (bodyVars.length > 0) components.push({ type: 'body', parameters: bodyVars.map(param) });

  return { type: 'template', template: { name: template.name, language: { code: template.language }, components } };
}
