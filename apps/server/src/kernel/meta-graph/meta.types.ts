/** Everything needed to call Meta for one connected number. Decrypted only in memory. */
export interface MetaCredentials {
  accessToken: string;
  appSecret: string;
  metaAppId: string;
  wabaId: string;
  phoneNumberId: string;
  webhookPathId: string;
  verifyToken: string;
}

export interface MetaPhoneNumber {
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating: string;
  nameStatus: string;
  /** Unique contacts reachable in 24 hours, or null when unlimited or unknown. */
  messagingLimit: number | null;
}

export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  text?: string;
  example?: Record<string, unknown>;
  buttons?: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
}

export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  parameter_format?: string;
  components: MetaTemplateComponent[];
}

export interface MetaTemplateCreate {
  name: string;
  language: string;
  category: string;
  parameter_format: 'POSITIONAL' | 'NAMED';
  components: MetaTemplateComponent[];
}

export interface MetaFile {
  name: string;
  mime: string;
  bytes: Buffer;
}

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly httpStatus: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'MetaApiError';
  }
}

/** The Graph API calls ChatWave makes (PRD section 9.1), mockable in tests and local work. */
export interface MetaGraphClient {
  debugToken(): Promise<{ valid: boolean; scopes: string[] }>;
  getPhoneNumber(): Promise<MetaPhoneNumber>;
  getWaba(): Promise<{ id: string; name: string }>;
  subscribeApp(): Promise<void>;
  listTemplates(): Promise<MetaTemplate[]>;
  createTemplate(template: MetaTemplateCreate): Promise<{ id: string; status: string; category: string }>;
  /** Resubmits an existing template with new content, for example after a rejection. */
  editTemplate(metaTemplateId: string, template: MetaTemplateCreate): Promise<void>;
  /** Deletes one language version when the template ID is given, otherwise every language of the name. */
  deleteTemplate(name: string, metaTemplateId?: string): Promise<void>;
  /** Resumable upload of a template header sample; returns the handle (MED-05). */
  uploadTemplateSample(file: MetaFile): Promise<string>;
  /** Uploads media for sending by ID; returns the media ID (MED-06). */
  uploadMedia(file: MetaFile): Promise<string>;
  sendMessage(payload: Record<string, unknown>): Promise<{ wamid: string }>;
}
