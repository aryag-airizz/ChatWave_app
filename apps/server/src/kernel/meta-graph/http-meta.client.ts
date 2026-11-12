import { MESSAGING_LIMIT_TIERS } from '@chatwave/contracts';
import { env } from '../config/env';
import {
  MetaApiError,
  MetaCredentials,
  MetaFile,
  MetaGraphClient,
  MetaPhoneNumber,
  MetaTemplate,
  MetaTemplateCreate,
} from './meta.types';

const TIMEOUT_MS = 15_000;

/** Calls the real Graph API. The version is configuration, reviewed at each Meta release. */
export class HttpMetaGraphClient implements MetaGraphClient {
  private readonly base = `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;

  constructor(private readonly creds: MetaCredentials) {}

  private async request<T>(path: string, init: RequestInit & { auth?: string } = {}): Promise<T> {
    const { auth, ...rest } = init;
    const response = await fetch(`${this.base}${path}`, {
      ...rest,
      headers: { authorization: auth ?? `Bearer ${this.creds.accessToken}`, ...rest.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
    if (!response.ok || body.error) {
      throw new MetaApiError(
        body.error?.message ?? `Meta returned HTTP ${response.status}`,
        body.error?.code ?? 0,
        response.status,
        body.error,
      );
    }
    return body;
  }

  private json(body: unknown): RequestInit {
    return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  }

  async debugToken() {
    const appToken = `${this.creds.metaAppId}|${this.creds.appSecret}`;
    const result = await this.request<{ data: { is_valid: boolean; scopes?: string[] } }>(
      `/debug_token?input_token=${encodeURIComponent(this.creds.accessToken)}`,
      { auth: `Bearer ${appToken}` },
    );
    return { valid: result.data.is_valid, scopes: result.data.scopes ?? [] };
  }

  async getPhoneNumber(): Promise<MetaPhoneNumber> {
    const r = await this.request<Record<string, string>>(
      `/${this.creds.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,name_status,messaging_limit_tier`,
    );
    return {
      displayPhoneNumber: r.display_phone_number ?? '',
      verifiedName: r.verified_name ?? '',
      qualityRating: r.quality_rating ?? 'UNKNOWN',
      nameStatus: r.name_status ?? 'UNKNOWN',
      messagingLimit: MESSAGING_LIMIT_TIERS[r.messaging_limit_tier ?? ''] ?? null,
    };
  }

  getWaba() {
    return this.request<{ id: string; name: string }>(`/${this.creds.wabaId}?fields=id,name`);
  }

  async subscribeApp() {
    await this.request(`/${this.creds.wabaId}/subscribed_apps`, { method: 'POST' });
  }

  async listTemplates() {
    const templates: MetaTemplate[] = [];
    let path: string | null =
      `/${this.creds.wabaId}/message_templates?limit=100&fields=id,name,language,category,status,parameter_format,components`;
    while (path) {
      const page: { data: MetaTemplate[]; paging?: { next?: string } } = await this.request(path);
      templates.push(...page.data);
      path = page.paging?.next ? page.paging.next.replace(this.base, '') : null;
    }
    return templates;
  }

  createTemplate(template: MetaTemplateCreate) {
    return this.request<{ id: string; status: string; category: string }>(
      `/${this.creds.wabaId}/message_templates`,
      this.json(template),
    );
  }

  async editTemplate(metaTemplateId: string, template: MetaTemplateCreate) {
    // Name and language cannot change on an existing template; Meta reviews the new content again.
    await this.request(`/${metaTemplateId}`, this.json({ category: template.category, components: template.components }));
  }

  async deleteTemplate(name: string, metaTemplateId?: string) {
    const query = new URLSearchParams(metaTemplateId ? { hsm_id: metaTemplateId, name } : { name });
    await this.request(`/${this.creds.wabaId}/message_templates?${query}`, {
      method: 'DELETE',
    });
  }

  async uploadTemplateSample(file: MetaFile) {
    const query = new URLSearchParams({
      file_name: file.name,
      file_length: String(file.bytes.length),
      file_type: file.mime,
    });
    const session = await this.request<{ id: string }>(`/${this.creds.metaAppId}/uploads?${query}`, { method: 'POST' });
    const uploaded = await this.request<{ h: string }>(`/${session.id}`, {
      method: 'POST',
      auth: `OAuth ${this.creds.accessToken}`,
      headers: { file_offset: '0' },
      body: new Uint8Array(file.bytes),
    });
    return uploaded.h;
  }

  async uploadMedia(file: MetaFile) {
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', file.mime);
    form.set('file', new Blob([new Uint8Array(file.bytes)], { type: file.mime }), file.name);
    const result = await this.request<{ id: string }>(`/${this.creds.phoneNumberId}/media`, { method: 'POST', body: form });
    return result.id;
  }

  async sendMessage(payload: Record<string, unknown>) {
    const result = await this.request<{ messages: Array<{ id: string }> }>(
      `/${this.creds.phoneNumberId}/messages`,
      this.json({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
    );
    const wamid = result.messages[0]?.id;
    if (!wamid) throw new MetaApiError('Meta accepted the message but returned no ID', 0, 200);
    return { wamid };
  }
}
