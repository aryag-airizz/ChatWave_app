'use client';

import { createConnectionSchema, type CreateConnectionInput } from '@chatwave/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Callout } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';
import { useCreateConnection } from './hooks';

/** Where each value is found in Meta's dashboards (CON-01). */
const FIELDS: Array<{ name: keyof CreateConnectionInput; label: string; hint: string; placeholder?: string; secret?: boolean }> = [
  { name: 'label', label: 'Label', hint: 'A name your team will recognise, like “Sales line”.', placeholder: 'Sales line' },
  { name: 'wabaId', label: 'WhatsApp Business Account ID', hint: 'WhatsApp Manager → Account tools → Phone numbers, shown above the number list.', placeholder: '102290129340398' },
  { name: 'phoneNumberId', label: 'Phone number ID', hint: 'Meta app dashboard → WhatsApp → API setup, under the “From” number.', placeholder: '106540352242922' },
  { name: 'metaAppId', label: 'App ID', hint: 'Meta app dashboard → App settings → Basic.', placeholder: '1234567890123456' },
  { name: 'appSecret', label: 'App secret', hint: 'Same page as the app ID. Click Show. Used to verify that webhooks come from Meta.', secret: true },
  { name: 'accessToken', label: 'Permanent access token', hint: 'Business settings → System users → Generate token, with whatsapp_business_messaging and whatsapp_business_management.', secret: true },
];

const MOCK_VALUES: CreateConnectionInput = {
  label: 'Demo number',
  wabaId: '102290129340398',
  phoneNumberId: String(100000000000000 + Math.floor(Math.random() * 899999999999999)),
  metaAppId: '1234567890123456',
  appSecret: 'demo-app-secret-0123456789abcdef',
  accessToken: 'demo-access-token-0123456789abcdefghijklmnop',
};

export function ConnectionFormDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mockMode } = useSession();
  const create = useCreateConnection();
  const form = useForm<CreateConnectionInput>({ resolver: zodResolver(createConnectionSchema), defaultValues: { label: '', wabaId: '', phoneNumberId: '', metaAppId: '', appSecret: '', accessToken: '' } });

  const submit = form.handleSubmit((values) =>
    create.mutate(values, {
      onSuccess: () => {
        toast.success('Number added and tested');
        form.reset();
        onClose();
      },
    }),
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a WhatsApp number"
      description="Enter the details from your Meta app. Secrets are encrypted and never shown again."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Save and test
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {mockMode && (
          <Callout tone="warning" title="Test mode">
            Meta is simulated, so any values work.{' '}
            <button type="button" className="font-semibold underline" onClick={() => form.reset(MOCK_VALUES)}>
              Fill demo values
            </button>
          </Callout>
        )}
        {create.error && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
        {FIELDS.map((field) => (
          <Field key={field.name} label={field.label} hint={field.hint} error={form.formState.errors[field.name]?.message}>
            {(props) => (
              <Input {...props} {...form.register(field.name)} type={field.secret ? 'password' : 'text'} placeholder={field.placeholder} autoComplete="off" spellCheck={false} />
            )}
          </Field>
        ))}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
