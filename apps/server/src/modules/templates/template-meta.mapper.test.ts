import type { TemplateContent } from '@chatwave/contracts';
import { describe, expect, it } from 'vitest';
import { buildTemplateMessage, fromMetaTemplate, MissingVariableError, toMetaComponents } from './template-meta.mapper';

const content: TemplateContent = {
  header: { type: 'IMAGE', mediaAssetId: 'asset' },
  body: 'Hi {{first_name}}, you are invited to {{event_name}} soon.',
  footer: 'Reply STOP to opt out',
  buttons: [{ type: 'QUICK_REPLY', text: "I'm interested" }],
  samples: { first_name: 'Anil', event_name: 'Kochi Expo' },
};

describe('template mapper', () => {
  it('builds Meta components with named examples and the header handle', () => {
    const components = toMetaComponents(content, 'HANDLE');
    expect(components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE'] } });
    expect(components[1]?.example).toEqual({
      body_text_named_params: [
        { param_name: 'first_name', example: 'Anil' },
        { param_name: 'event_name', example: 'Kochi Expo' },
      ],
    });
    expect(components.map((c) => c.type)).toEqual(['HEADER', 'BODY', 'FOOTER', 'BUTTONS']);
  });

  it('uses positional examples for numbered variables', () => {
    const [body] = toMetaComponents({ ...content, header: { type: 'NONE' }, body: 'Hi {{1}}, see {{2}} now.', samples: { '1': 'A', '2': 'B' } }, null);
    expect(body?.example).toEqual({ body_text: [['A', 'B']] });
  });

  it('round-trips a Meta template', () => {
    const imported = fromMetaTemplate({ id: '1', name: 'x', language: 'en', category: 'MARKETING', status: 'APPROVED', components: toMetaComponents(content, 'H') });
    expect(imported.body).toBe(content.body);
    expect(imported.samples).toEqual(content.samples);
    expect(imported.header).toEqual({ type: 'IMAGE', mediaAssetId: null });
  });

  it('builds a send payload and refuses empty variables', () => {
    const template = { name: 'invite', language: 'en', content };
    const message = buildTemplateMessage(template, { first_name: 'Anil', event_name: 'Expo' }, 'MEDIA');
    expect(message.template.components).toEqual([
      { type: 'header', parameters: [{ type: 'image', image: { id: 'MEDIA' } }] },
      { type: 'body', parameters: [{ type: 'text', parameter_name: 'first_name', text: 'Anil' }, { type: 'text', parameter_name: 'event_name', text: 'Expo' }] },
    ]);
    expect(() => buildTemplateMessage(template, { first_name: 'Anil' }, 'MEDIA')).toThrow(MissingVariableError);
  });
});
