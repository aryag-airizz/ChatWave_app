'use client';

import { Ban, Download, Pause, Pencil, Play, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Callout, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { StatTile } from '@/features/analytics/stat-tile';
import { useCampaign, useCampaignAction, useUpdateStep } from '@/features/campaigns/hooks';
import { Field, Input, Select } from '@/components/ui/form';
import { useTemplates } from '@/features/templates/hooks';
import { useSession } from '@/features/session/session';
import { downloadFile, errorMessage } from '@/lib/api';
import { formatDateTime, formatNumber, formatPercent } from '@/lib/format';
import type { CampaignDetail, CampaignStep, MessageStats } from '@/lib/types';

/** Rolls message statuses up into the funnel figures shown in reports (RPT-01). */
function funnel(stats: MessageStats) {
  const read = stats.read ?? 0;
  const delivered = read + (stats.delivered ?? 0);
  const sent = delivered + (stats.sent ?? 0);
  return { sent, delivered, read, failed: stats.failed ?? 0, skipped: stats.skipped ?? 0, waiting: (stats.queued ?? 0) + (stats.sending ?? 0), replies: stats.replies ?? 0 };
}

/** <input type=datetime-local> works in the browser's own time zone. */
const toLocalInput = (iso: string) => {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Change the time or template of a send that has not started (CMP-15). */
function EditStepDialog({ campaign, step, onClose }: { campaign: CampaignDetail; step: CampaignStep; onClose: () => void }) {
  const update = useUpdateStep(campaign.id);
  const { data: templates } = useTemplates({ status: 'approved', connectionId: campaign.connectionId });
  const options = templates?.filter((t) => campaign.settings.messages.some((m) => m.templateId === t.id)) ?? [];
  const [when, setWhen] = useState(toLocalInput(step.scheduledAt));
  const [templateId, setTemplateId] = useState('');
  const current = options.find((t) => t.name === step.templateName)?.id ?? '';
  const chosen = templateId || current;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Edit send ${step.position + 1}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={update.isPending}
            disabled={!when}
            onClick={() =>
              update.mutate(
                { stepId: step.id, input: { scheduledAt: new Date(when).toISOString(), ...(chosen && chosen !== current ? { templateId: chosen } : {}) } },
                { onSuccess: () => (toast.success('Send updated'), onClose()), onError: (e) => void toast.error(errorMessage(e)) },
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Send at" hint="In your browser's time zone.">
          {(props) => <Input {...props} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}
        </Field>
        {options.length > 1 && (
          <Field label="Template">
            {(props) => (
              <Select {...props} value={chosen} onChange={(e) => setTemplateId(e.target.value)}>
                {options.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
    </Dialog>
  );
}

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useSession();
  const { data: campaign, error, isPending, refetch } = useCampaign(id);
  const action = useCampaignAction(id);
  const [cancelling, setCancelling] = useState(false);
  const [editingStep, setEditingStep] = useState<CampaignStep | null>(null);
  const updateStep = useUpdateStep(id);

  const draft = campaign?.status === 'draft';
  useEffect(() => {
    if (draft) router.replace(`/campaigns/${id}/edit`);
  }, [draft, id, router]);

  if (error) return <ErrorState error={error} retry={refetch} />;
  if (isPending || draft) return <PageLoader />;

  const totals = funnel(campaign.stats);
  const canManage = can('campaigns.manage');
  const run = (name: 'pause' | 'resume' | 'cancel', done: string) =>
    action.mutate(name, { onSuccess: () => (toast.success(done), setCancelling(false)), onError: (e) => toast.error(errorMessage(e)) });
  const stopped = campaign.steps.filter((step) => step.status === 'stopped');
  const live = campaign.status === 'running' || campaign.status === 'paused';

  return (
    <>
      <PageHeader
        title={campaign.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={campaign.status} />
            <span>
              {campaign.type === 'journey' ? `Series of ${campaign.steps.length} sends` : 'Broadcast'} · launched {formatDateTime(campaign.launchedAt)}
            </span>
          </span>
        }
        back={{ href: '/campaigns', label: 'Campaigns' }}
        actions={
          <>
            {can('reports.view') && (
              <Button variant="secondary" onClick={() => downloadFile(`/reports/campaigns/${id}/export.csv`, `${campaign.name}.csv`).catch((e) => toast.error(errorMessage(e)))}>
                <Download className="size-4" aria-hidden />
                Export results
              </Button>
            )}
            {canManage && campaign.status === 'running' && (
              <Button variant="secondary" loading={action.isPending} onClick={() => run('pause', 'Campaign paused')}>
                <Pause className="size-4" aria-hidden />
                Pause
              </Button>
            )}
            {canManage && campaign.status === 'paused' && (
              <Button loading={action.isPending} onClick={() => run('resume', 'Campaign resumed')}>
                <Play className="size-4" aria-hidden />
                Resume
              </Button>
            )}
            {canManage && (campaign.status === 'running' || campaign.status === 'paused') && (
              <Button variant="danger-ghost" onClick={() => setCancelling(true)}>
                <Ban className="size-4" aria-hidden />
                Cancel
              </Button>
            )}
          </>
        }
      />

      <div className="space-y-6">
        {campaign.status === 'paused' && <Callout tone="warning">This campaign is paused. Nothing sends until you resume it.</Callout>}
        {stopped.map((step) => (
          <Callout key={step.id} tone="danger" title={`Send ${step.position + 1} was stopped`}>
            {step.stoppedReason}
          </Callout>
        ))}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatTile label="Contacts" value={formatNumber(campaign.enrolled)} detail="Enrolled at launch" />
          <StatTile label="Sent" value={formatNumber(totals.sent)} detail={totals.waiting > 0 ? `${formatNumber(totals.waiting)} in the queue` : `${formatNumber(totals.failed)} failed, ${formatNumber(totals.skipped)} skipped`} />
          <StatTile label="Delivered" value={formatPercent(totals.delivered, totals.sent)} detail={`${formatNumber(totals.delivered)} messages`} />
          <StatTile label="Read" value={formatPercent(totals.read, totals.delivered)} detail={`${formatNumber(totals.read)} messages`} />
          <StatTile label="Replies" value={formatNumber(totals.replies)} detail={`${formatPercent(totals.replies, totals.delivered)} of delivered`} className="col-span-2 lg:col-span-1" />
        </div>

        <Card>
          <CardHeader title="Sends" description="Each dated send and how its messages did." />
          <Table wideFirstColumn={false}>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>When</Th>
                <Th>Template</Th>
                <Th>Status</Th>
                <Th className="text-right">Sent</Th>
                <Th className="text-right">Delivered</Th>
                <Th className="text-right">Read</Th>
                <Th className="text-right">Failed</Th>
                <Th className="text-right">Skipped</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {campaign.steps.map((step) => {
                const s = funnel(step.stats);
                const started = step.status !== 'scheduled' && step.status !== 'cancelled';
                const cell = (value: string) => (started ? value : '–');
                return (
                  <Tr key={step.id}>
                    <Td className="text-muted tabular-nums">{step.position + 1}</Td>
                    <Td className="whitespace-nowrap">{formatDateTime(step.scheduledAt, campaign.settings.timezone)}</Td>
                    <Td>{step.templateName}</Td>
                    <Td>
                      <StatusBadge status={step.status} />
                    </Td>
                    <Td className="text-right tabular-nums">{cell(formatNumber(s.sent))}</Td>
                    <Td className="text-right tabular-nums">{cell(formatPercent(s.delivered, s.sent))}</Td>
                    <Td className="text-right tabular-nums">{cell(formatPercent(s.read, s.delivered))}</Td>
                    <Td className="text-right tabular-nums">{cell(formatNumber(s.failed))}</Td>
                    <Td className="text-right tabular-nums">{cell(formatNumber(s.skipped))}</Td>
                    <Td>
                      {canManage && live && step.status === 'scheduled' && (
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" aria-label={`Edit send ${step.position + 1}`} title="Edit" onClick={() => setEditingStep(step)}>
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Cancel send ${step.position + 1}`}
                            title="Cancel this send"
                            onClick={() =>
                              window.confirm(`Cancel send ${step.position + 1}? The other sends stay as planned.`) &&
                              updateStep.mutate({ stepId: step.id, input: { cancel: true } }, { onSuccess: () => toast.success('Send cancelled'), onError: (e) => void toast.error(errorMessage(e)) })
                            }
                          >
                            <X className="size-4" />
                          </Button>
                        </div>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      </div>

      {editingStep && <EditStepDialog campaign={campaign} step={editingStep} onClose={() => setEditingStep(null)} />}

      <Dialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title="Cancel this campaign?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(false)}>
              Keep running
            </Button>
            <Button variant="danger" loading={action.isPending} onClick={() => run('cancel', 'Campaign cancelled')}>
              Cancel campaign
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">Messages still in the queue and all future sends are dropped. Messages already sent cannot be recalled. This cannot be undone.</p>
      </Dialog>
    </>
  );
}
