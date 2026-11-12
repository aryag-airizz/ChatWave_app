'use client';

import { Copy, Send } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Callout, ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { useConnections } from '@/features/connections/hooks';
import { QuickSendDialog } from '@/features/sending/quick-send-dialog';
import { useSession } from '@/features/session/session';
import { useDuplicateTemplate, useTemplate } from '@/features/templates/hooks';
import { PhonePreview } from '@/features/templates/phone-preview';
import { TemplateBuilder } from '@/features/templates/template-builder';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const STATUS_NOTES: Record<string, string> = {
  submitting: 'Sending this template to Meta…',
  pending: 'Meta is reviewing this template. Most reviews finish within a few minutes; this page updates by itself.',
  paused: 'Meta paused this template after negative feedback from recipients. It cannot be sent until Meta lifts the pause.',
  disabled: 'Meta disabled this template. Duplicate it and submit a revised version.',
};

export default function TemplatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useSession();
  const { data: template, error, isPending, refetch } = useTemplate(id);
  const { data: connections } = useConnections();
  const duplicate = useDuplicateTemplate();
  const [sending, setSending] = useState(false);

  if (isPending || !connections) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={refetch} />;

  const editable = template.status === 'draft' || template.status === 'rejected';
  if (editable)
    return (
      <>
        <PageHeader title={template.name} back={{ href: '/templates', label: 'Templates' }} />
        <TemplateBuilder key={template.updatedAt} connections={connections} template={template} />
      </>
    );

  return (
    <>
      <PageHeader
        title={template.name}
        back={{ href: '/templates', label: 'Templates' }}
        actions={
          <>
            <Button
              variant="secondary"
              loading={duplicate.isPending}
              onClick={() => duplicate.mutate(template.id, { onSuccess: (copy) => router.push(`/templates/${copy.id}`), onError: (e) => toast.error(errorMessage(e)) })}
            >
              <Copy className="size-4" aria-hidden />
              Duplicate
            </Button>
            {template.status === 'approved' && can('campaigns.manage') && (
              <Button onClick={() => setSending(true)}>
                <Send className="size-4" aria-hidden />
                Quick send
              </Button>
            )}
          </>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          {STATUS_NOTES[template.status] && <Callout tone={template.status === 'pending' || template.status === 'submitting' ? 'info' : 'warning'}>{STATUS_NOTES[template.status]}</Callout>}
          <Card>
            <CardHeader title="Details" action={<StatusBadge status={template.status} />} />
            <CardBody>
              <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                {[
                  ['WhatsApp number', template.connectionLabel ?? '–'],
                  ['Category', template.category.charAt(0) + template.category.slice(1).toLowerCase()],
                  ['Language', template.language],
                  ['Submitted', formatDateTime(template.submittedAt)],
                  ['Variables', template.variables.length > 0 ? template.variables.map((v) => `{{${v}}}`).join(', ') : 'None'],
                  ['Buttons', template.content.buttons.length > 0 ? template.content.buttons.map((b) => b.text).join(', ') : 'None'],
                ].map(([term, value]) => (
                  <div key={term}>
                    <dt className="text-xs text-faint">{term}</dt>
                    <dd className="mt-0.5 font-medium break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardBody>
          </Card>
          <p className="text-[13px] text-muted">Submitted templates cannot be edited here yet. Duplicate this one to make a new version.</p>
        </div>
        <PhonePreview content={template.content} headerImageUrl={template.headerMedia?.url} />
      </div>
      {sending && <QuickSendDialog template={template} open onClose={() => setSending(false)} />}
    </>
  );
}
