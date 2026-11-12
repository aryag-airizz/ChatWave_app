'use client';

import { CheckCircle2, ChevronDown, CircleX, KeyRound, RefreshCw, Unplug } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, StatusBadge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CopyField } from '@/components/ui/copy-field';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { Connection } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useConnectionDetail, useDisconnect, useRotateToken, useTestConnection } from './hooks';

const QUALITY: Record<string, { label: string; tone: Tone }> = {
  GREEN: { label: 'High quality', tone: 'success' },
  YELLOW: { label: 'Medium quality', tone: 'warning' },
  RED: { label: 'Low quality', tone: 'danger' },
};

const WEBHOOK_STEPS = [
  'Open your Meta app → WhatsApp → Configuration.',
  'Paste the callback URL and verify token, then click Verify and save.',
  'Subscribe to these webhook fields: messages, message_template_status_update, message_template_quality_update, template_category_update, phone_number_quality_update, account_update.',
  'Publish the app (switch it to Live), then come back and click Test connection.',
];

function WebhookSetup({ connectionId }: { connectionId: string }) {
  const { data, isPending } = useConnectionDetail(connectionId, true);
  if (isPending || !data) return <Spinner className="my-4" />;
  return (
    <div className="space-y-4 pt-4">
      <CopyField label="Callback URL" value={data.webhookUrl} />
      <CopyField label="Verify token" value={data.verifyToken} />
      <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-muted">
        {WEBHOOK_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

export function ConnectionCard({ connection }: { connection: Connection }) {
  const [setupOpen, setSetupOpen] = useState(connection.status !== 'active' || !connection.webhookVerifiedAt);
  const [rotating, setRotating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [token, setToken] = useState('');
  const test = useTestConnection();
  const rotate = useRotateToken();
  const disconnect = useDisconnect();
  const quality = QUALITY[connection.qualityRating ?? ''];
  const notify = { onError: (error: unknown) => toast.error(errorMessage(error)) };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{connection.label}</h2>
            <StatusBadge status={connection.status} />
            {quality && <Badge tone={quality.tone}>{quality.label}</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">
            {connection.displayPhone ?? `Phone number ID ${connection.phoneNumberId}`}
            {connection.verifiedName && ` · ${connection.verifiedName}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={test.isPending} onClick={() => test.mutate(connection.id, { ...notify, onSuccess: () => toast.success('Connection tested') })}>
            <RefreshCw className="size-4" aria-hidden />
            Test connection
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setRotating(true)}>
            <KeyRound className="size-4" aria-hidden />
            Rotate token
          </Button>
          <Button variant="danger-ghost" size="sm" onClick={() => setConfirming(true)}>
            <Unplug className="size-4" aria-hidden />
            Disconnect
          </Button>
        </div>
      </div>

      <ul className="grid gap-px border-y border-border bg-border sm:grid-cols-2">
        {connection.checks.map((check) => (
          <li key={check.key} className="flex gap-3 bg-surface px-5 py-3.5">
            {check.ok ? <CheckCircle2 className="mt-0.5 size-[18px] shrink-0 text-primary" aria-label="Passed" /> : <CircleX className="mt-0.5 size-[18px] shrink-0 text-danger" aria-label="Failed" />}
            <div className="min-w-0 text-[13px] leading-snug">
              <p className="font-medium">{check.label}</p>
              <p className="text-muted">{check.detail}</p>
              {check.fix && <p className="mt-1 text-danger-soft-fg">{check.fix}</p>}
            </div>
          </li>
        ))}
      </ul>

      <dl className="flex flex-wrap gap-x-8 gap-y-2 px-5 py-3.5 text-[13px]">
        {[
          ['Display name', connection.nameStatus?.toLowerCase().replace(/_/g, ' ') ?? '–'],
          ['Daily limit', connection.messagingLimit ? `${formatNumber(connection.messagingLimit)} new conversations` : 'No limit reported'],
          ['Token', `ends in ${connection.tokenLast4}`],
          ['Last webhook', formatDateTime(connection.lastWebhookAt)],
          ['Last checked', formatDateTime(connection.lastCheckedAt)],
        ].map(([term, value]) => (
          <div key={term}>
            <dt className="text-xs text-faint">{term}</dt>
            <dd className="font-medium first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="border-t border-border px-5 py-3">
        <button type="button" onClick={() => setSetupOpen((v) => !v)} aria-expanded={setupOpen} className="flex w-full items-center justify-between text-sm font-medium">
          Webhook setup
          <ChevronDown className={cn('size-4 text-muted transition-transform', setupOpen && 'rotate-180')} aria-hidden />
        </button>
        {setupOpen && <WebhookSetup connectionId={connection.id} />}
      </div>

      <Dialog
        open={rotating}
        onClose={() => setRotating(false)}
        title="Rotate access token"
        description="Paste a new system-user token. The number stays connected and the tests run again."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRotating(false)}>
              Cancel
            </Button>
            <Button
              loading={rotate.isPending}
              disabled={token.trim().length < 20}
              onClick={() =>
                rotate.mutate(
                  { id: connection.id, accessToken: token.trim() },
                  { ...notify, onSuccess: () => (toast.success('Token rotated'), setToken(''), setRotating(false)) },
                )
              }
            >
              Save token
            </Button>
          </>
        }
      >
        <Field label="New access token">{(props) => <Input {...props} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />}</Field>
      </Dialog>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Disconnect ${connection.label}?`}
        description="Campaigns on this number stop sending. Templates, contacts and message history are kept."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep connected
            </Button>
            <Button variant="danger" loading={disconnect.isPending} onClick={() => disconnect.mutate(connection.id, { ...notify, onSuccess: () => toast.success('Number disconnected') })}>
              Disconnect
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">You can reconnect the same number later with its Meta details.</p>
      </Dialog>
    </Card>
  );
}
