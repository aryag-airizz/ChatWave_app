'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { authClient } from '@/lib/auth-client';

export function AuthForm({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signUp = mode === 'sign-up';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const result = signUp
      ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
      : await authClient.signIn.email({ email: email.trim(), password });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? (signUp ? 'The account could not be created.' : 'Email or password is incorrect.'));
      return;
    }
    queryClient.clear();
    router.replace('/dashboard');
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo className="text-xl" /></div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-card sm:p-7">
          <h1 className="text-xl font-semibold tracking-tight">{signUp ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-1 text-sm text-muted">
            {signUp ? 'Run WhatsApp campaigns and answer replies from one place.' : 'Sign in to your ChatWave workspace.'}
          </p>
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {error && <Callout tone="danger">{error}</Callout>}
            {signUp && (
              <Field label="Your name">
                {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />}
              </Field>
            )}
            <Field label="Work email">
              {(props) => <Input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />}
            </Field>
            <Field label="Password" hint={signUp ? 'At least 8 characters.' : undefined}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={signUp ? 'new-password' : 'current-password'}
                  minLength={8}
                  required
                />
              )}
            </Field>
            <Button type="submit" className="w-full" loading={busy} disabled={!email || password.length < 8 || (signUp && !name.trim())}>
              {signUp ? 'Create account' : 'Sign in'}
            </Button>
          </form>
        </div>
        <p className="mt-5 text-center text-sm text-muted">
          {signUp ? 'Already have an account? ' : 'New to ChatWave? '}
          <Link href={signUp ? '/sign-in' : '/sign-up'} className="font-medium text-primary hover:underline">
            {signUp ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </div>
    </div>
  );
}
