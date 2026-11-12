'use client';

import { FlaskConical, Rocket } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Callout, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/form';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate, formatNumber, formatPaise } from '@/lib/format';
import { useCampaignAction, useCampaignPreview, useTestSend } from '../hooks';
import type { StepProps } from './types';

const MAX_TEST_NUMBERS = 10;

/** Sends every message of the draft to a few of your own numbers before launch (CMP-09). */
function TestSendDialog({ campaignId, open, onClose }: { campaignId: string; open: boolean; onClose: () => void }) {
  const test = useTestSend(campaignId);
  const [numbers, setNumbers] = useState('');
  const phones = numbers.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Send a test"
      description="Each number gets every message in this campaign now, with sample values where the contact has no data."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={test.isPending}
            disabled={phones.length === 0 || phones.length > MAX_TEST_NUMBERS}
            onClick={() =>
              test.mutate(phones, {
                onSuccess: (result) => {
                  if (result.queued > 0) toast.success(`${result.queued} test ${result.queued === 1 ? 'message is' : 'messages are'} on the way`);
                  if (result.rejected.length > 0) toast.warning(`Skipped: ${result.rejected.map((r) => `${r.phone} (${r.reason.toLowerCase()})`).join(', ')}`);
                  if (result.queued > 0) onClose();
                },
                onError: (e) => void toast.error(errorMessage(e)),
              })
            }
          >
            Send test
          </Button>
        </>
      }
    >
      <Field label="Your team's numbers" hint="Up to 10, one per line or separated by commas." error={phones.length > MAX_TEST_NUMBERS ? 'A test goes to 10 numbers at most.' : undefined}>
        {(props) => <Textarea {...props} value={numbers} onChange={(e) => setNumbers(e.target.value)} rows={3} placeholder="98470 12345" />}
      </Field>
    </Dialog>
  );
}

/** Step 6: audience counts, every dated send, the cost estimate, then launch (CMP-07). */
export function ReviewStep({ campaignId, draft }: StepProps) {
  const router = useRouter();
  const { can } = useSession();
  const { data: preview, error, isPending, refetch } = useCampaignPreview(campaignId);
  const action = useCampaignAction(campaignId);
  const [confirming, setConfirming] = useState(false);
  const [testing, setTesting] = useState(false);

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;

  const { audience, sends } = preview;
  const excluded = audience ? audience.optedOut + audience.invalid : 0;
  const ready = preview.issues.length === 0;
  const sendsAtLaunch = draft.phases.some((p) => p.recurrence.kind === 'now');
  const firstSend = sends[0];

  const launch = () =>
    action.mutate('launch', {
      onSuccess: () => {
        toast.success('Campaign launched');
        router.push(`/campaigns/${campaignId}`);
      },
      onError: (e) => {
        toast.error(errorMessage(e));
        setConfirming(false);
        void refetch();
      },
    });

  return (
    <div className="space-y-6">
      {!ready && (
        <Callout tone="danger" title="Fix these before launching">
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {preview.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Callout>
      )}
      {preview.warnings.map((warning) => (
        <Callout key={warning} tone="warning">
          {warning}
        </Callout>
      ))}

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-subtle p-4">
          <dt className="text-xs text-muted">Recipients</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(audience?.eligible ?? 0)}</dd>
          <dd className="mt-0.5 text-xs text-muted">
            {excluded > 0 ? `${formatNumber(excluded)} left out: ${formatNumber(audience!.optedOut)} opted out, ${formatNumber(audience!.invalid)} invalid` : 'Nobody left out'}
          </dd>
        </div>
        <div className="rounded-xl bg-subtle p-4">
          <dt className="text-xs text-muted">Messages</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(preview.totalMessages)}</dd>
          <dd className="mt-0.5 text-xs text-muted">
            {sends.length} {sends.length === 1 ? 'send' : 'sends'} × {formatNumber(audience?.eligible ?? 0)} contacts, at most
          </dd>
        </div>
        <div className="rounded-xl bg-subtle p-4">
          <dt className="text-xs text-muted">Estimated Meta charges</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatPaise(preview.estimatedCostPaise)}</dd>
          <dd className="mt-0.5 text-xs text-muted">Including GST. Meta bills your WhatsApp account directly.</dd>
        </div>
      </dl>

      {sends.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border">
          <Table wideFirstColumn={false}>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>When ({draft.timezone.split('/')[1]?.replace('_', ' ')} time)</Th>
                <Th>Template</Th>
                <Th className="text-right">Est. cost</Th>
              </tr>
            </thead>
            <tbody>
              {sends.map((send, index) => (
                <Tr key={index}>
                  <Td className="text-muted tabular-nums">{index + 1}</Td>
                  <Td className="whitespace-nowrap">
                    {draft.phases[send.phaseIndex]?.recurrence.kind === 'now' && !send.movedByWindow ? 'At launch' : `${formatCalendarDate(send.localDate)}, ${send.localTime}`}
                  </Td>
                  <Td>
                    {send.templateName ?? '–'}
                    {send.category && <span className="ml-2 text-xs text-muted capitalize">{send.category.toLowerCase()}</span>}
                  </Td>
                  <Td className="text-right tabular-nums">{formatPaise(send.estimatedCostPaise)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {can('campaigns.manage') && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setTesting(true)} disabled={draft.messages.length === 0}>
            <FlaskConical className="size-4" aria-hidden />
            Send a test
          </Button>
          <Button onClick={() => setConfirming(true)} disabled={!ready}>
            <Rocket className="size-4" aria-hidden />
            Launch campaign
          </Button>
        </div>
      )}

      <TestSendDialog campaignId={campaignId} open={testing} onClose={() => setTesting(false)} />

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Launch “${draft.name}”?`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button onClick={launch} loading={action.isPending}>
              Launch
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          {formatNumber(audience?.eligible ?? 0)} contacts will receive up to {sends.length} {sends.length === 1 ? 'message' : 'messages'} each.{' '}
          {sendsAtLaunch
            ? 'The first message starts sending immediately.'
            : firstSend
              ? `The first message goes out on ${formatCalendarDate(firstSend.localDate)} at ${firstSend.localTime}.`
              : ''}{' '}
          You can pause or cancel at any time, but a launched campaign can no longer be edited.
        </p>
      </Dialog>
    </div>
  );
}
