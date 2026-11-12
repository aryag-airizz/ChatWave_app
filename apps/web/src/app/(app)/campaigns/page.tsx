'use client';

import { Megaphone, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/ui/badge';
import { Button, buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useCampaigns, useDeleteCampaign } from '@/features/campaigns/hooks';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatNumber, formatPercent } from '@/lib/format';

export default function CampaignsPage() {
  const { can } = useSession();
  const { data, error, isPending, refetch } = useCampaigns();
  const remove = useDeleteCampaign();
  const canManage = can('campaigns.manage');
  const newButton = canManage && (
    <Link href="/campaigns/new" className={buttonClass()}>
      <Plus className="size-4" aria-hidden />
      New campaign
    </Link>
  );

  return (
    <>
      <PageHeader title="Campaigns" description="Broadcasts and multi-step series sent to your contacts." actions={data && data.length > 0 ? newButton : undefined} />
      <Card>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} retry={refetch} />
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={Megaphone} title="No campaigns yet" description="Upload a list, choose approved templates, set a schedule and launch, all in one guided flow." action={newButton} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Campaign</Th>
                <Th>Status</Th>
                <Th className="text-right">Contacts</Th>
                <Th className="text-right">Sent</Th>
                <Th className="text-right">Delivered</Th>
                <Th className="text-right">Read</Th>
                <Th className="text-right">Replies</Th>
                <Th>Next send</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((campaign) => {
                const s = campaign.stats;
                const delivered = (s.delivered ?? 0) + (s.read ?? 0);
                const sent = (s.sent ?? 0) + delivered;
                const draft = campaign.status === 'draft';
                return (
                  <Tr key={campaign.id}>
                    <Td>
                      <Link href={draft ? `/campaigns/${campaign.id}/edit` : `/campaigns/${campaign.id}`} className="font-medium hover:text-primary hover:underline">
                        {campaign.name}
                      </Link>
                      <p className="text-xs text-muted">
                        {campaign.connectionLabel}
                        {!draft && ` · ${campaign.steps} ${campaign.steps === 1 ? 'send' : 'sends'}`}
                      </p>
                    </Td>
                    <Td>
                      <StatusBadge status={campaign.status} />
                    </Td>
                    <Td className="text-right tabular-nums">{draft ? '–' : formatNumber(campaign.enrolled)}</Td>
                    <Td className="text-right tabular-nums">{draft ? '–' : formatNumber(sent)}</Td>
                    <Td className="text-right tabular-nums">{formatPercent(delivered, sent)}</Td>
                    <Td className="text-right tabular-nums">{formatPercent(s.read ?? 0, delivered)}</Td>
                    <Td className="text-right tabular-nums">{draft ? '–' : formatNumber(s.replies ?? 0)}</Td>
                    <Td className="whitespace-nowrap text-muted">{campaign.status === 'running' || campaign.status === 'paused' ? formatDateTime(campaign.nextSendAt) : '–'}</Td>
                    <Td className="text-right">
                      {draft && canManage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete draft ${campaign.name}`}
                          title="Delete draft"
                          onClick={() => window.confirm(`Delete the draft “${campaign.name}”?`) && remove.mutate(campaign.id, { onSuccess: () => toast.success('Draft deleted'), onError: (e) => toast.error(errorMessage(e)) })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
