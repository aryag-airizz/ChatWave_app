'use client';

import { Plus, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { ConnectionCard } from '@/features/connections/connection-card';
import { ConnectionFormDialog } from '@/features/connections/connection-form';
import { useConnections } from '@/features/connections/hooks';

export default function WhatsAppSettingsPage() {
  const { data, error, isPending, refetch } = useConnections();
  const [adding, setAdding] = useState(false);
  const addButton = (
    <Button onClick={() => setAdding(true)}>
      <Plus className="size-4" aria-hidden />
      Add number
    </Button>
  );

  return (
    <>
      <PageHeader
        title="WhatsApp numbers"
        description="Connect the WhatsApp Business numbers this workspace sends from. Each number has its own templates and sending queue."
        actions={data && data.length > 0 ? addButton : undefined}
      />
      {isPending ? (
        <PageLoader />
      ) : error ? (
        <ErrorState error={error} retry={refetch} />
      ) : data.length === 0 ? (
        <Card>
          <EmptyState
            icon={Smartphone}
            title="Connect your first number"
            description="Add the IDs and token from your Meta app. ChatWave checks them, gives you a webhook URL, and imports your existing templates."
            action={addButton}
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {data.map((connection) => (
            <ConnectionCard key={connection.id} connection={connection} />
          ))}
        </div>
      )}
      <ConnectionFormDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
