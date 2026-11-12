import type {
  AlertTrigger,
  CampaignSettings,
  CampaignStatus,
  ConnectionCheck,
  ContactStatus,
  ImportStatus,
  Role,
  ScheduledSend,
  SegmentRules,
  TemplateContent,
  TemplateStatus,
  VariableSource,
} from '@chatwave/contracts';

/** Shapes returned by the ChatWave API. */

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  role: Role;
  status: 'active' | 'suspended';
  sendingPaused: boolean;
}

export interface Me {
  user: { id: string; email: string; name: string };
  workspaces: WorkspaceSummary[];
  metaMode: 'mock' | 'live';
  platformAdmin: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  timezone: string;
  businessAddress: string | null;
  gstin: string | null;
  sendingPaused: boolean;
}

export interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  invitedAt: string;
}

export interface Connection {
  id: string;
  label: string;
  wabaId: string;
  phoneNumberId: string;
  metaAppId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  nameStatus: string | null;
  qualityRating: string | null;
  messagingLimit: number | null;
  tokenLast4: string;
  status: 'pending' | 'active' | 'paused' | 'disconnected';
  checks: ConnectionCheck[];
  webhookVerifiedAt: string | null;
  lastWebhookAt: string | null;
  lastCheckedAt: string | null;
}

export interface ConnectionDetail extends Connection {
  webhookUrl: string;
  verifyToken: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  url: string;
  thumbUrl: string;
  createdAt: string;
  usage: Record<string, number>;
}

export interface Template {
  id: string;
  connectionId: string;
  connectionLabel: string | null;
  name: string;
  language: string;
  category: string;
  status: TemplateStatus;
  rejectionReason: string | null;
  content: TemplateContent;
  variables: string[];
  headerMedia: MediaAsset | null;
  submittedAt: string | null;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  contacts: number;
}

export interface Contact {
  id: string;
  phoneE164: string;
  name: string | null;
  attributes: Record<string, unknown>;
  consentSource: string | null;
  consentAt: string | null;
  status: ContactStatus;
  marketingOptOut: boolean;
  lastInboundAt: string | null;
  createdAt: string;
  tags: Array<{ id: string; name: string }>;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ImportJob {
  id: string;
  fileName: string;
  headers: string[];
  status: ImportStatus;
  total: number;
  processed: number;
  valid: number;
  invalid: number;
  duplicates: number;
  rejectCount: number;
  error: string | null;
  createdAt: string;
}

export interface ImportUpload extends ImportJob {
  preview: string[][];
  suggestedMapping: Record<string, string>;
}

export type MessageStats = Record<string, number>;

export interface Campaign {
  id: string;
  connectionId: string;
  name: string;
  type: 'broadcast' | 'journey';
  status: CampaignStatus;
  settings: CampaignSettings;
  launchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CampaignListItem extends Campaign {
  connectionLabel: string;
  nextSendAt: string | null;
  steps: number;
  enrolled: number;
  stats: MessageStats;
}

export interface CampaignStep {
  id: string;
  position: number;
  templateName: string;
  category: string;
  scheduledAt: string;
  status: 'scheduled' | 'sending' | 'completed' | 'cancelled' | 'stopped';
  stoppedReason: string | null;
  recipients: number;
  variableMap: Record<string, VariableSource>;
  stats: MessageStats;
}

export interface CampaignDetail extends Campaign {
  enrolled: number;
  stats: MessageStats;
  steps: CampaignStep[];
}

export interface CampaignPreview {
  audience: AudienceCounts | null;
  sends: Array<ScheduledSend & { templateName: string | null; category: string | null; recipients: number; spreadDays: number; estimatedCostPaise: number }>;
  totalMessages: number;
  estimatedCostPaise: number;
  issues: string[];
  warnings: string[];
}

export interface Conversation {
  id: string;
  state: 'open' | 'resolved';
  unreadCount: number;
  windowExpiresAt: string | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  lastMessageDirection: 'in' | 'out' | null;
  connectionId: string;
  connectionLabel: string;
  contactId: string;
  contactName: string | null;
  contactPhone: string;
  contactStatus: ContactStatus;
  sourceCampaign: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
}

export interface ThreadMessage {
  id: string;
  direction: 'in' | 'out';
  type: 'template' | 'text' | 'image' | 'button' | 'other' | 'note';
  text: string | null;
  status: string;
  errorMessage: string | null;
  templateName: string | null;
  campaignName: string | null;
  sentByName: string | null;
  createdAt: string;
  media: MediaAsset | null;
}

export interface Thread {
  conversation: { id: string; state: 'open' | 'resolved'; connectionId: string; windowExpiresAt: string | null; assigneeId: string | null };
  contact: Contact;
  messages: ThreadMessage[];
}

export interface Overview {
  setup: { connections: number; templates: number; contacts: number; campaigns: number; unread: number };
  totals: { sent: number; delivered: number; read: number; failed: number; replies: number };
  series: Array<{ day: string; sent: number; delivered: number; read: number; replies: number }>;
  recentCampaigns: CampaignListItem[];
}

export interface Notice {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AlertRule {
  id: string;
  name: string;
  trigger: AlertTrigger;
  match: string;
  campaignId: string | null;
  recipientIds: string[];
  throttleMinutes: number;
  enabled: boolean;
}

export interface AudienceCounts {
  total: number;
  eligible: number;
  optedOut: number;
  invalid: number;
}

export interface Segment {
  id: string;
  name: string;
  rules: SegmentRules;
  counts: AudienceCounts;
}

export interface ContactActivity {
  timeline: Array<{
    id: string;
    direction: 'in' | 'out';
    type: string;
    text: string | null;
    status: string;
    errorMessage: string | null;
    templateName: string | null;
    campaignName: string | null;
    createdAt: string;
  }>;
  campaigns: Array<{ campaignId: string; name: string; campaignStatus: CampaignStatus; status: 'active' | 'stopped'; stoppedReason: string | null; enrolledAt: string }>;
}

export interface AdminWorkspace {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  sending_paused: boolean;
  created_at: string;
  owner_email: string | null;
  pending_owner: string | null;
  members: number;
  numbers: number;
  worst_quality: string | null;
  contacts: number;
  messages_this_month: number;
  last_activity: string | null;
}

export interface DeadLetter {
  id: string;
  workspace: string;
  connection: string;
  attempts: number;
  error: string | null;
  receivedAt: string;
  fields: string[];
}

export interface RateCards {
  current: Record<string, number>;
  entries: Array<{ id: string; country: string; category: string; pricePaise: number; effectiveFrom: string }>;
}
