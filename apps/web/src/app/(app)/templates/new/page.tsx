'use client';

import { Smartphone } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { useConnections } from '@/features/connections/hooks';
import { TemplateBuilder } from '@/features/templates/template-builder';

export default function NewTemplatePage() {
  const { data: connections, isPending } = useConnections();
  return (
    <>
      <PageHeader title="New template" back={{ href: '/templates', label: 'Templates' }} />
      {isPending ? (
        <PageLoader />
      ) : !connections?.length ? (
        <Card>
          <EmptyState
            icon={Smartphone}
            title="Connect a WhatsApp number first"
            description="Templates are created on the WhatsApp account behind a number."
            action={
              <Link href="/settings/whatsapp" className={buttonClass()}>
                Connect a number
              </Link>
            }
          />
        </Card>
      ) : (
        <TemplateBuilder connections={connections} />
      )}
    </>
  );
}
