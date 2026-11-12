'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Callout, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { useMe } from '@/features/session/session';
import { api, ApiError, errorMessage, setWorkspaceId } from '@/lib/api';
import { TIMEZONES } from '@/lib/timezones';
import type { Workspace } from '@/lib/types';

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me, error, isPending } = useMe();
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace('/sign-in');
  }, [error, router]);

  const create = useMutation({
    mutationFn: () => api<Workspace>('/workspaces', { method: 'POST', body: { name, timezone } }),
    onSuccess: (workspace) => {
      setWorkspaceId(workspace.id);
      queryClient.clear();
      router.replace('/dashboard');
    },
  });

  if (isPending || !me) return <PageLoader />;
  const first = me.workspaces.length === 0;

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo className="text-xl" /></div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-card sm:p-7">
          <h1 className="text-xl font-semibold tracking-tight">{first ? `Welcome, ${me.user.name.split(' ')[0]}` : 'New workspace'}</h1>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            A workspace holds one business: its WhatsApp numbers, templates, contacts and team.
          </p>
          <form
            className="mt-6 space-y-4"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            {create.error && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
            <Field label="Business name">
              {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} placeholder="Kochi Expo Events" autoFocus required />}
            </Field>
            <Field label="Time zone" hint="Send times and reports use this time zone.">
              {(props) => (
                <Select {...props} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                  {TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="flex gap-2 pt-1">
              {!first && (
                <Button variant="secondary" onClick={() => router.back()}>
                  Cancel
                </Button>
              )}
              <Button type="submit" className="flex-1" loading={create.isPending} disabled={name.trim().length < 2}>
                Create workspace
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
