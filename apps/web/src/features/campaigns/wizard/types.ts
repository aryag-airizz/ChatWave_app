import type { CampaignSettings } from '@chatwave/contracts';
import type { Connection } from '@/lib/types';

/** Everything the wizard edits: the campaign's name and number plus its settings. */
export interface WizardDraft extends CampaignSettings {
  name: string;
  connectionId: string;
}

export interface StepProps {
  campaignId: string;
  draft: WizardDraft;
  onChange: (patch: Partial<WizardDraft>) => void;
  connections: Connection[];
}

export const WIZARD_STEPS = [
  { id: 'basics', label: 'Basics' },
  { id: 'audience', label: 'Audience' },
  { id: 'messages', label: 'Messages' },
  { id: 'frequency', label: 'Frequency' },
  { id: 'rules', label: 'Rules' },
  { id: 'review', label: 'Review' },
] as const;

export type StepId = (typeof WIZARD_STEPS)[number]['id'];
