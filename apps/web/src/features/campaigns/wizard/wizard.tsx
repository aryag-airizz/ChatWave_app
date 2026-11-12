'use client';

import { Check } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ComponentType } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { errorMessage } from '@/lib/api';
import type { CampaignDetail, Connection } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useUpdateCampaign } from '../hooks';
import { AudienceStep } from './audience-step';
import { BasicsFields, basicsValid } from './basics-step';
import { FrequencyStep, phasesValid } from './frequency-step';
import { MessagesStep } from './messages-step';
import { ReviewStep } from './review-step';
import { RulesStep } from './rules-step';
import { WIZARD_STEPS, type StepId, type StepProps, type WizardDraft } from './types';

const BasicsStep = ({ draft, onChange, connections }: StepProps) => <BasicsFields value={draft} onChange={onChange} connections={connections} />;

const STEP_VIEWS: Record<StepId, { component: ComponentType<StepProps>; title: string; valid: (draft: WizardDraft) => boolean }> = {
  basics: { component: BasicsStep, title: 'Campaign basics', valid: basicsValid },
  audience: { component: AudienceStep, title: 'Who should receive this?', valid: (d) => d.audience !== null },
  messages: { component: MessagesStep, title: 'What do you want to send?', valid: (d) => d.messages.length > 0 },
  frequency: { component: FrequencyStep, title: 'When should it send?', valid: (d) => phasesValid(d.phases) },
  rules: { component: RulesStep, title: 'Reply and frequency rules', valid: () => true },
  review: { component: ReviewStep, title: 'Review and launch', valid: () => true },
};

/** The guided campaign flow. Each step saves to the draft, so it can be left and resumed (CMP-14). */
export function CampaignWizard({ campaign, connections }: { campaign: CampaignDetail; connections: Connection[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get('step') as StepId | null;
  const stepIndex = Math.max(0, WIZARD_STEPS.findIndex((s) => s.id === requested));
  const step = WIZARD_STEPS[stepIndex]!;
  const view = STEP_VIEWS[step.id];

  const [draft, setDraft] = useState<WizardDraft>({ name: campaign.name, connectionId: campaign.connectionId, ...campaign.settings });
  const update = useUpdateCampaign(campaign.id);
  const valid = view.valid(draft);

  const goTo = async (index: number) => {
    const target = WIZARD_STEPS[index];
    if (!target) return;
    // Going forward always saves; going back saves only when the step is complete.
    if (valid) {
      try {
        await update.mutateAsync(draft);
      } catch (error) {
        toast.error(errorMessage(error));
        return;
      }
    } else if (index > stepIndex) return;
    router.replace(`/campaigns/${campaign.id}/edit?step=${target.id}`, { scroll: true });
  };

  const Step = view.component;
  return (
    <div className="space-y-5">
      <nav aria-label="Campaign steps">
        <ol className="flex gap-1 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((item, index) => {
            const done = index < stepIndex;
            const current = index === stepIndex;
            return (
              <li key={item.id} className="min-w-fit flex-1">
                <button
                  type="button"
                  onClick={() => index < stepIndex && goTo(index)}
                  disabled={index > stepIndex}
                  aria-current={current ? 'step' : undefined}
                  className={cn('flex w-full items-center gap-2 border-t-2 px-1 pt-2.5 pb-1 text-left text-[13px] font-medium', current ? 'border-primary text-fg' : done ? 'border-primary text-muted hover:text-fg' : 'border-border text-faint')}
                >
                  <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]', done ? 'bg-primary text-primary-fg' : current ? 'bg-primary-soft text-primary-soft-fg' : 'bg-subtle')}>
                    {done ? <Check className="size-3" aria-hidden /> : index + 1}
                  </span>
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Card>
        <CardBody className="sm:p-6">
          <h2 className="mb-5 text-lg font-semibold tracking-tight">{view.title}</h2>
          <Step campaignId={campaign.id} draft={draft} onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))} connections={connections} />
        </CardBody>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Button variant="secondary" onClick={() => (stepIndex === 0 ? router.push('/campaigns') : goTo(stepIndex - 1))} disabled={update.isPending}>
          {stepIndex === 0 ? 'Save and close' : 'Back'}
        </Button>
        {step.id !== 'review' && (
          <Button onClick={() => goTo(stepIndex + 1)} loading={update.isPending} disabled={!valid}>
            Continue
          </Button>
        )}
      </div>
    </div>
  );
}
