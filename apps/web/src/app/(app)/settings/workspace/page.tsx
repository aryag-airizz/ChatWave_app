'use client';

import { updateWorkspaceSchema, type UpdateWorkspaceInput } from '@chatwave/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { OctagonPause, Play } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { meKey } from '@/features/session/session';
import { api, errorMessage } from '@/lib/api';
import { TIMEZONES } from '@/lib/timezones';
import type { Workspace } from '@/lib/types';

export default function WorkspaceSettingsPage() {
  const queryClient = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['workspace'], queryFn: () => api<Workspace>('/workspace') });
  const form = useForm<UpdateWorkspaceInput>({ resolver: zodResolver(updateWorkspaceSchema) });
  const save = useMutation({
    mutationFn: (input: UpdateWorkspaceInput) => api<Workspace>('/workspace', { method: 'PATCH', body: input }),
    onSuccess: (workspace) => {
      toast.success('Workspace saved');
      queryClient.setQueryData(['workspace'], workspace);
      void queryClient.invalidateQueries({ queryKey: meKey });
    },
    onError: (e) => void toast.error(errorMessage(e)),
  });

  useEffect(() => {
    if (data) form.reset({ name: data.name, timezone: data.timezone, businessAddress: data.businessAddress, gstin: data.gstin });
  }, [data, form]);

  const [confirming, setConfirming] = useState(false);
  const sending = useMutation({
    mutationFn: (paused: boolean) => api<Workspace>('/workspace/sending', { method: 'POST', body: { paused } }),
    onSuccess: (workspace) => {
      toast.success(workspace.sendingPaused ? 'All sending is paused' : 'Sending is back on');
      setConfirming(false);
      queryClient.setQueryData(['workspace'], workspace);
      void queryClient.invalidateQueries({ queryKey: meKey });
    },
    onError: (e) => void toast.error(errorMessage(e)),
  });

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;
  const errors = form.formState.errors;
  // The form resets with null for empty fields, so the cleaner must accept it.
  const blankToNull = (value: string | null | undefined) => value?.trim() || null;

  return (
    <div className="max-w-2xl">
      <PageHeader title="Workspace" description="Details of the business this workspace belongs to." />
      <Card>
        <CardBody>
          <form onSubmit={form.handleSubmit((values) => save.mutate(values))} className="space-y-5">
            <Field label="Business name" error={errors.name?.message}>
              {(props) => <Input {...props} {...form.register('name')} />}
            </Field>
            <Field label="Time zone" hint="Used for send times, the daily message cap and reports.">
              {(props) => (
                <Select {...props} {...form.register('timezone')}>
                  {TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Business address" optional error={errors.businessAddress?.message}>
              {(props) => <Textarea {...props} {...form.register('businessAddress', { setValueAs: blankToNull })} rows={3} />}
            </Field>
            <Field label="GSTIN" optional hint="15 characters. Used on invoices when billing arrives." error={errors.gstin?.message}>
              {(props) => <Input {...props} {...form.register('gstin', { setValueAs: (v: string | null) => blankToNull(v)?.toUpperCase() ?? null })} maxLength={15} className="max-w-xs uppercase" />}
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
                Save changes
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Emergency stop" description="Pauses every campaign, quick send and reply in this workspace within seconds. Nothing is lost: waiting messages go out when you turn sending back on." />
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            Sending is <strong>{data.sendingPaused ? 'paused' : 'on'}</strong>.
          </p>
          {data.sendingPaused ? (
            <Button onClick={() => sending.mutate(false)} loading={sending.isPending}>
              <Play className="size-4" aria-hidden />
              Turn sending back on
            </Button>
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)}>
              <OctagonPause className="size-4" aria-hidden />
              Pause all sending
            </Button>
          )}
        </CardBody>
      </Card>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Pause all sending?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep sending
            </Button>
            <Button variant="danger" loading={sending.isPending} onClick={() => sending.mutate(true)}>
              Pause all sending
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">Every campaign and reply in this workspace stops until someone turns sending back on. Incoming messages still arrive in the inbox.</p>
      </Dialog>
    </div>
  );
}
