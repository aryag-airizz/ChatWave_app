'use client';

import { createContactSchema } from '@chatwave/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Callout } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { errorMessage } from '@/lib/api';
import { useCreateContact } from './hooks';

interface FormValues {
  phone: string;
  name: string;
  tags: string;
  consentSource: string;
}

const formSchema = z.object({
  phone: createContactSchema.shape.phone,
  name: z.string(),
  tags: z.string(),
  consentSource: createContactSchema.shape.consentSource,
});

export function AddContactDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateContact();
  const form = useForm<FormValues>({
    defaultValues: { phone: '', name: '', tags: '', consentSource: '' },
    resolver: zodResolver(formSchema),
  });

  const submit = form.handleSubmit((values) =>
    create.mutate(
      { phone: values.phone, name: values.name || undefined, consentSource: values.consentSource, tags: values.tags.split(',').map((t) => t.trim()).filter(Boolean) },
      {
        onSuccess: () => {
          toast.success('Contact added');
          form.reset();
          onClose();
        },
      },
    ),
  );
  const errors = form.formState.errors;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a contact"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Add contact
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {create.error && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
        <Field label="Phone number" hint="Indian numbers can leave out +91." error={errors.phone?.message}>
          {(props) => <Input {...props} {...form.register('phone')} inputMode="tel" placeholder="98470 12345" />}
        </Field>
        <Field label="Name" optional>
          {(props) => <Input {...props} {...form.register('name')} />}
        </Field>
        <Field label="Where did they agree to hear from you?" error={errors.consentSource?.message}>
          {(props) => <Input {...props} {...form.register('consentSource')} placeholder="Shop enquiry form" />}
        </Field>
        <Field label="Tags" optional hint="Separate with commas.">
          {(props) => <Input {...props} {...form.register('tags')} />}
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
