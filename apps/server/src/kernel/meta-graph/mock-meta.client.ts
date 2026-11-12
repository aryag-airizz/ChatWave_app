import { Logger } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { env } from '../config/env';
import {
  MetaApiError,
  MetaCredentials,
  MetaFile,
  MetaGraphClient,
  MetaTemplate,
  MetaTemplateCreate,
} from './meta.types';

const logger = new Logger('MockMeta');
const REPLIES = ['Yes, interested!', 'Please share more details', 'What is the price?', 'Thanks 👍', 'Can I bring a friend?'];

/**
 * Stands in for Meta during local work (META_MODE=mock). It answers API calls
 * and then posts signed webhooks back to our own ingress, so approvals,
 * delivery statuses and replies travel the same path as in production.
 */
export class MockMetaGraphClient implements MetaGraphClient {
  constructor(private readonly creds: MetaCredentials) {}

  private get webhookUrl() {
    return `${env.API_PUBLIC_URL}/webhooks/meta/${this.creds.webhookPathId}`;
  }

  /** Numbers ending in these digits fail, so error handling can be seen locally. */
  private simulatedFailure(to: string): MetaApiError | null {
    if (to.endsWith('0000')) return new MetaApiError('Message undeliverable', 131026, 400);
    if (to.endsWith('0001')) return new MetaApiError('User stopped marketing messages', 131050, 400);
    return null;
  }

  private deliver(field: string, value: Record<string, unknown>, delayMs: number) {
    setTimeout(() => {
      const body = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [{ id: this.creds.wabaId, changes: [{ field, value }] }],
      });
      const signature = `sha256=${createHmac('sha256', this.creds.appSecret).update(body).digest('hex')}`;
      fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
        body,
      }).catch((error: Error) => logger.warn(`Mock webhook not delivered: ${error.message}`));
    }, delayMs).unref();
  }

  private messagesValue(extra: Record<string, unknown>) {
    return {
      messaging_product: 'whatsapp',
      metadata: { display_phone_number: '15550001234', phone_number_id: this.creds.phoneNumberId },
      ...extra,
    };
  }

  private status(wamid: string, to: string, status: string, delayMs: number) {
    const statuses = [{ id: wamid, status, timestamp: String(Math.floor((Date.now() + delayMs) / 1000)), recipient_id: to }];
    this.deliver('messages', this.messagesValue({ statuses }), delayMs);
  }

  /** Posts an inbound text message as if the contact had replied. */
  simulateInbound(from: string, text: string, name?: string, delayMs = 0) {
    const wa = from.replace(/^\+/, '');
    this.deliver(
      'messages',
      this.messagesValue({
        contacts: name ? [{ profile: { name }, wa_id: wa }] : [],
        messages: [
          { from: wa, id: `wamid.mock.in.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } },
        ],
      }),
      delayMs,
    );
  }

  async debugToken() {
    return { valid: true, scopes: ['whatsapp_business_messaging', 'whatsapp_business_management'] };
  }

  async getPhoneNumber() {
    return {
      displayPhoneNumber: `+91 90000 ${this.creds.phoneNumberId.slice(-5)}`,
      verifiedName: 'ChatWave Demo Business',
      qualityRating: 'GREEN',
      nameStatus: 'APPROVED',
      messagingLimit: 1_000,
    };
  }

  async getWaba() {
    return { id: this.creds.wabaId, name: 'Demo WhatsApp Business Account' };
  }

  async subscribeApp() {
    // Meta verifies the callback URL when the app is configured; do the same handshake here.
    const challenge = randomUUID();
    const query = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': this.creds.verifyToken, 'hub.challenge': challenge });
    await fetch(`${this.webhookUrl}?${query}`).catch(() => undefined);
  }

  async listTemplates(): Promise<MetaTemplate[]> {
    return [
      {
        id: `mock-${this.creds.wabaId}-hello`,
        name: 'hello_world',
        language: 'en_US',
        category: 'UTILITY',
        status: 'APPROVED',
        components: [
          { type: 'HEADER', format: 'TEXT', text: 'Hello World' },
          { type: 'BODY', text: 'Welcome and congratulations! This message demonstrates your ability to send a WhatsApp message from the Cloud API.' },
          { type: 'FOOTER', text: 'WhatsApp Business Platform sample message' },
        ],
      },
    ];
  }

  /** Reviews a template a few seconds later, the way Meta does. */
  private review(id: string, template: MetaTemplateCreate) {
    const rejected = template.name.includes('reject');
    this.deliver(
      'message_template_status_update',
      {
        event: rejected ? 'REJECTED' : 'APPROVED',
        message_template_id: id,
        message_template_name: template.name,
        message_template_language: template.language,
        reason: rejected ? 'INVALID_FORMAT' : 'NONE',
      },
      4_000,
    );
  }

  async createTemplate(template: MetaTemplateCreate) {
    const id = `mock-${randomUUID()}`;
    this.review(id, template);
    return { id, status: 'PENDING', category: template.category };
  }

  async editTemplate(metaTemplateId: string, template: MetaTemplateCreate) {
    this.review(metaTemplateId, template);
  }

  async deleteTemplate() {}

  async uploadTemplateSample(file: MetaFile) {
    return `mock-handle:${file.name}:${file.bytes.length}`;
  }

  async uploadMedia() {
    return `mock-media-${randomUUID()}`;
  }

  async sendMessage(payload: Record<string, unknown>) {
    const to = String(payload.to ?? '');
    const failure = this.simulatedFailure(to);
    if (failure) throw failure;

    const wamid = `wamid.mock.${randomUUID()}`;
    this.status(wamid, to, 'sent', 300);
    this.status(wamid, to, 'delivered', 1_200);
    const roll = Math.random();
    if (roll < 0.7) this.status(wamid, to, 'read', 3_500);
    // A share of template recipients reply, so the inbox has something to show.
    if (payload.type === 'template' && roll < 0.2) {
      const text = roll < 0.02 ? 'STOP' : REPLIES[Math.floor(Math.random() * REPLIES.length)]!;
      this.simulateInbound(to, text, undefined, 6_000);
    }
    return { wamid };
  }
}
