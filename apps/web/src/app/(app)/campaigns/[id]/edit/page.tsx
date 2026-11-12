'use client';

import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { useCampaign } from '@/features/campaigns/hooks';
import { CampaignWizard } from '@/features/campaigns/wizard/wizard';
import { useConnections } from '@/features/connections/hooks';

export default function EditCampaignPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: campaign, error, isPending, refetch } = useCampaign(id);
  const { data: connections } = useConnections();

  const launched = campaign && campaign.status !== 'draft';
  useEffect(() => {
    if (launched) router.replace(`/campaigns/${id}`);
  }, [launched, id, router]);

  if (error) return <ErrorState error={error} retry={refetch} />;
  if (isPending || !connections || launched) return <PageLoader />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={campaign.name} description="Draft. Your progress is saved at each step." back={{ href: '/campaigns', label: 'Campaigns' }} />
      <Suspense fallback={<PageLoader />}>
        <CampaignWizard campaign={campaign} connections={connections} />
      </Suspense>
    </div>
  );
}
