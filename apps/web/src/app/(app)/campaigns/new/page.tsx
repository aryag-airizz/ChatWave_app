'use client';

import { Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Callout, EmptyState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { useCreateCampaign } from '@/features/campaigns/hooks';
import { BasicsFields, basicsValid, type BasicsValue } from '@/features/campaigns/wizard/basics-step';
import { useConnections } from '@/features/connections/hooks';
import { useSession } from '@/features/session/session';
import { errorMessage } from '@/lib/api';

export default function NewCampaignPage() {
  const router = useRouter();
  const { workspace } = useSession();
  const { data: connections, isPending } = useConnections();
  const create = useCreateCampaign();
  const [value, setValue] = useState<BasicsValue>({ name: '', connectionId: '', timezone: workspace.timezone, sendWindow: { start: '08:00', end: '20:30' } });

  const active = connections?.filter((c) => c.status === 'active') ?? [];
  useEffect(() => {
    if (!value.connectionId && active[0]) setValue((current) => ({ ...current, connectionId: active[0]!.id }));
  }, [active, value.connectionId]);

  if (isPending) return <PageLoader />;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New campaign" description="Six short steps: basics, audience, messages, frequency, rules, then review and launch." back={{ href: '/campaigns', label: 'Campaigns' }} />
      <Card>
        {active.length === 0 ? (
          <EmptyState
            icon={Smartphone}
            title="Connect a WhatsApp number first"
            description="A campaign sends from one of your connected numbers."
            action={
              <Link href="/settings/whatsapp" className={buttonClass()}>
                Connect a number
              </Link>
            }
          />
        ) : (
          <CardBody className="sm:p-6">
            {create.error && <Callout tone="danger" className="mb-4">{errorMessage(create.error)}</Callout>}
            <BasicsFields value={value} onChange={(patch) => setValue((current) => ({ ...current, ...patch }))} connections={connections ?? []} />
            <div className="mt-6 flex justify-end">
              <Button
                loading={create.isPending}
                disabled={!basicsValid(value)}
                onClick={() => create.mutate({ ...value, name: value.name.trim() }, { onSuccess: (campaign) => router.push(`/campaigns/${campaign.id}/edit?step=audience`) })}
              >
                Continue
              </Button>
            </div>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
