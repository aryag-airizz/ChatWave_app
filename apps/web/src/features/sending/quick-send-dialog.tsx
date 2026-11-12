'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Callout } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/form';
import { ImageField } from '@/features/media/media-picker';
import { useQuickSend } from '@/features/templates/hooks';
import { TemplateBubble } from '@/features/templates/phone-preview';
import { errorMessage } from '@/lib/api';
import type { MediaAsset, Template } from '@/lib/types';

const MAX_NUMBERS = 100;

/** Send an approved template to a few numbers without creating a campaign (SND-09). */
export function QuickSendDialog({ template, open, onClose }: { template: Template; open: boolean; onClose: () => void }) {
  const [numbers, setNumbers] = useState('');
  const [values, setValues] = useState<Record<string, string>>(template.content.samples);
  const [image, setImage] = useState<MediaAsset | null>(template.headerMedia);
  const [consent, setConsent] = useState(false);
  const send = useQuickSend();

  const phones = numbers.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
  const needsImage = template.content.header.type === 'IMAGE';
  const missing = template.variables.filter((v) => !values[v]?.trim());
  const ready = phones.length > 0 && phones.length <= MAX_NUMBERS && missing.length === 0 && consent && (!needsImage || image);

  const submit = () =>
    send.mutate(
      { templateId: template.id, mediaAssetId: image?.id ?? null, phones, variables: values, consentConfirmed: true },
      {
        onSuccess: (result) => {
          if (result.queued > 0) toast.success(`Sending to ${result.queued} ${result.queued === 1 ? 'number' : 'numbers'}`);
          if (result.rejected.length > 0) toast.warning(`${result.rejected.length} skipped: ${result.rejected.map((r) => `${r.phone} (${r.reason.toLowerCase()})`).join(', ')}`);
          if (result.queued > 0) onClose();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Quick send: ${template.name}`}
      description="Send this template to up to 100 numbers now. Opted-out numbers are skipped."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={send.isPending} disabled={!ready}>
            Send to {phones.length || 0} {phones.length === 1 ? 'number' : 'numbers'}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[1fr_260px]">
        <div className="space-y-4">
          <Field label="Phone numbers" hint="One per line or separated by commas. Indian numbers can leave out +91." error={phones.length > MAX_NUMBERS ? `Quick send takes up to ${MAX_NUMBERS} numbers. Use a campaign for bigger lists.` : undefined}>
            {(props) => <Textarea {...props} value={numbers} onChange={(e) => setNumbers(e.target.value)} rows={4} placeholder={'98470 12345\n+971 50 123 4567'} />}
          </Field>
          {template.variables.map((variable) => (
            <Field key={variable} label={`Value for {{${variable}}}`}>
              {(props) => <Input {...props} value={values[variable] ?? ''} onChange={(e) => setValues({ ...values, [variable]: e.target.value })} />}
            </Field>
          ))}
          {needsImage && (
            <div>
              <p className="mb-1.5 text-[13px] font-medium">Header image</p>
              <ImageField asset={image} onChange={setImage} />
            </div>
          )}
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
            These people agreed to receive WhatsApp messages from this business.
          </label>
          {send.error && <Callout tone="danger">{errorMessage(send.error)}</Callout>}
        </div>
        <div className="rounded-xl bg-chat-bg p-3">
          <TemplateBubble content={template.content} headerImageUrl={image?.url} values={values} />
        </div>
      </div>
    </Dialog>
  );
}
