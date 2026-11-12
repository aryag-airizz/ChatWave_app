'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Circle, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { StatusBadge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { DailyBars } from '@/features/analytics/daily-bars';
import { StatTile } from '@/features/analytics/stat-tile';
import { useSession } from '@/features/session/session';
import { api } from '@/lib/api';
import { formatNumber, formatPercent } from '@/lib/format';
import type { Overview } from '@/lib/types';

const SETUP_STEPS = [
  { key: 'connections', title: 'Connect a WhatsApp number', description: 'Add your Meta app details and verify the webhook.', href: '/settings/whatsapp', cta: 'Connect' },
  { key: 'templates', title: 'Get a template approved', description: 'Write a message, add an image, submit it to Meta.', href: '/templates/new', cta: 'Create' },
  { key: 'contacts', title: 'Import your contacts', description: 'Upload a CSV or Excel list with consent.', href: '/contacts/import', cta: 'Import' },
  { key: 'campaigns', title: 'Launch your first campaign', description: 'Pick an audience, messages and a schedule.', href: '/campaigns/new', cta: 'Start' },
] as const;

export default function DashboardPage() {
  const { user, workspace } = useSession();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/reports/overview'), refetchInterval: 20_000 });

  if (isPending) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;

  const { setup, totals, series, recentCampaigns } = data;
  const stepsDone = SETUP_STEPS.filter((step) => setup[step.key] > 0).length;
  const nextStep = SETUP_STEPS.find((step) => setup[step.key] === 0);
  const hasActivity = totals.sent + totals.replies > 0;

  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} description={`${workspace.name} · last 30 days`} />
      <div className="space-y-6">
        {nextStep && (
          <Card>
            <CardHeader title="Get ready to send" description={`${stepsDone} of ${SETUP_STEPS.length} steps done`} />
            <ol>
              {SETUP_STEPS.map((step) => {
                const done = setup[step.key] > 0;
                const isNext = step.key === nextStep.key;
                return (
                  <li key={step.key} className="flex items-center gap-3.5 border-b border-border px-5 py-3.5 last:border-b-0">
                    {done ? <CheckCircle2 className="size-5 shrink-0 text-primary" aria-label="Done" /> : <Circle className="size-5 shrink-0 text-border-strong" aria-label="To do" />}
                    <div className="min-w-0 flex-1">
                      <p className={done ? 'text-sm text-muted line-through' : 'text-sm font-medium'}>{step.title}</p>
                      {!done && <p className="text-[13px] text-muted">{step.description}</p>}
                    </div>
                    {!done && (
                      <Link href={step.href} className={buttonClass(isNext ? 'primary' : 'secondary', 'sm')}>
                        {step.cta}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Messages sent" value={formatNumber(totals.sent)} detail={totals.failed > 0 ? `${formatNumber(totals.failed)} failed` : 'Accepted by WhatsApp'} />
          <StatTile label="Delivered" value={formatPercent(totals.delivered, totals.sent)} detail={`${formatNumber(totals.delivered)} messages`} />
          <StatTile label="Read" value={formatPercent(totals.read, totals.delivered)} detail={`${formatNumber(totals.read)} of delivered`} />
          <StatTile label="Replies" value={formatNumber(totals.replies)} detail={setup.unread > 0 ? `${formatNumber(setup.unread)} unread in the inbox` : 'All caught up'} />
        </div>

        <Card>
          <CardHeader title="Messages sent per day" description="Last 14 days. Hover a bar for delivery, reads and replies." />
          <CardBody>{hasActivity ? <DailyBars series={series} /> : <p className="py-8 text-center text-sm text-muted">Your sending activity appears here after your first campaign.</p>}</CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent campaigns"
            action={
              recentCampaigns.length > 0 && (
                <Link href="/campaigns" className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
                  All campaigns
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              )
            }
          />
          {recentCampaigns.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No campaigns yet"
              description="A campaign sends approved templates to a list of contacts, once or on a schedule."
              action={
                <Link href="/campaigns/new" className={buttonClass()}>
                  New campaign
                </Link>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Campaign</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Sent</Th>
                  <Th className="text-right">Read</Th>
                  <Th className="text-right">Replies</Th>
                </tr>
              </thead>
              <tbody>
                {recentCampaigns.map((campaign) => {
                  const s = campaign.stats;
                  const sent = (s.sent ?? 0) + (s.delivered ?? 0) + (s.read ?? 0);
                  return (
                    <Tr key={campaign.id}>
                      <Td>
                        <Link href={campaign.status === 'draft' ? `/campaigns/${campaign.id}/edit` : `/campaigns/${campaign.id}`} className="font-medium hover:text-primary hover:underline">
                          {campaign.name}
                        </Link>
                      </Td>
                      <Td>
                        <StatusBadge status={campaign.status} />
                      </Td>
                      <Td className="text-right tabular-nums">{formatNumber(sent)}</Td>
                      <Td className="text-right tabular-nums">{formatPercent(s.read ?? 0, sent)}</Td>
                      <Td className="text-right tabular-nums">{formatNumber(s.replies ?? 0)}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
