import type { ConnectionCheck, CreateConnectionInput } from '@chatwave/contracts';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, ne } from 'drizzle-orm';
import { env } from '../../kernel/config/env';
import { CryptoService } from '../../kernel/crypto/crypto.service';
import { DB, type Database } from '../../kernel/db/db.module';
import { MetaGraphFactory } from '../../kernel/meta-graph/meta-graph.module';
import { MetaApiError, type MetaCredentials } from '../../kernel/meta-graph/meta.types';
import { waConnections } from './schema';

export type Connection = typeof waConnections.$inferSelect;

const REQUIRED_SCOPES = ['whatsapp_business_messaging', 'whatsapp_business_management'];

@Injectable()
export class ConnectionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly crypto: CryptoService,
    private readonly meta: MetaGraphFactory,
  ) { }

  /** What the browser may see. Tokens and app secrets never leave the server (CON-05). */
  private summary(c: Connection) {
    return {
      id: c.id,
      label: c.label,
      wabaId: c.wabaId,
      phoneNumberId: c.phoneNumberId,
      metaAppId: c.metaAppId,
      displayPhone: c.displayPhone,
      verifiedName: c.verifiedName,
      nameStatus: c.nameStatus,
      qualityRating: c.qualityRating,
      messagingLimit: c.messagingLimit,
      tokenLast4: c.tokenLast4,
      status: c.status,
      checks: c.checks ?? [],
      webhookVerifiedAt: c.webhookVerifiedAt,
      lastWebhookAt: c.lastWebhookAt,
      lastCheckedAt: c.lastCheckedAt,
      createdAt: c.createdAt,
    };
  }

  /** Adds the webhook setup values, for members who manage connections (CON-02). */
  private detail(c: Connection) {
    return {
      ...this.summary(c),
      webhookUrl: `${env.API_PUBLIC_URL}/webhooks/meta/${c.webhookPathId}`,
      verifyToken: env.META_MODE === 'mock'
        ? this.crypto.decrypt(c.verifyTokenCiphertext)
        : '',
    };
  }

  async list(workspaceId: string) {
    const rows = await this.db
      .select()
      .from(waConnections)
      .where(and(eq(waConnections.workspaceId, workspaceId), ne(waConnections.status, 'disconnected')))
      .orderBy(desc(waConnections.createdAt));
    return rows.map((c) => this.summary(c));
  }

  async find(workspaceId: string, id: string): Promise<Connection> {
    const [connection] = await this.db
      .select()
      .from(waConnections)
      .where(and(eq(waConnections.id, id), eq(waConnections.workspaceId, workspaceId)))
      .limit(1);
    if (!connection) throw new NotFoundException('WhatsApp number not found');
    return connection;
  }

  async get(workspaceId: string, id: string) {
    return this.detail(await this.find(workspaceId, id));
  }

  async findById(id: string): Promise<Connection | null> {
    const [connection] = await this.db.select().from(waConnections).where(eq(waConnections.id, id)).limit(1);
    return connection ?? null;
  }

  async findByWebhookPath(pathId: string): Promise<Connection | null> {
    const [connection] = await this.db.select().from(waConnections).where(eq(waConnections.webhookPathId, pathId)).limit(1);
    return connection ?? null;
  }

  /** Decrypts a connection's secrets for a Meta call. Keep the result in memory only. */
  /** Decrypts a connection's secrets for a Meta API call. */
  /** Decrypts a connection's secrets for a Meta API call. */
  credentials(c: Connection): MetaCredentials {
    return {
      accessToken: this.crypto.decrypt(c.tokenCiphertext),
      appSecret: this.crypto.decrypt(c.appSecretCiphertext),
      verifyToken: env.META_MODE === 'mock'
        ? this.crypto.decrypt(c.verifyTokenCiphertext)
        : '',
      metaAppId: c.metaAppId,
      wabaId: c.wabaId,
      phoneNumberId: c.phoneNumberId,
      webhookPathId: c.webhookPathId,
    };
  }

  async create(workspaceId: string, input: CreateConnectionInput) {
    const [taken] = await this.db
      .select()
      .from(waConnections)
      .where(eq(waConnections.phoneNumberId, input.phoneNumberId))
      .limit(1);
    if (taken && (taken.workspaceId !== workspaceId || taken.status !== 'disconnected'))
      throw new ConflictException('This phone number ID is already connected to ChatWave');

    const secrets = {
      label: input.label,
      wabaId: input.wabaId,
      metaAppId: input.metaAppId,
      tokenCiphertext: this.crypto.encrypt(input.accessToken),
      tokenLast4: input.accessToken.slice(-4),
      appSecretCiphertext: this.crypto.encrypt(input.appSecret),
      status: 'pending',
    };
    // Reconnecting a number keeps its webhook URL, templates and history.
    const [connection] = taken
      ? await this.db.update(waConnections).set(secrets).where(eq(waConnections.id, taken.id)).returning()
      : await this.db
        .insert(waConnections)
        .values({
          ...secrets,
          workspaceId,
          phoneNumberId: input.phoneNumberId,
          webhookPathId: this.crypto.randomToken(18),
          verifyTokenCiphertext: this.crypto.encrypt(this.crypto.randomToken(18)),
        })
        .returning();
    return this.runChecks(connection!);
  }

  async test(workspaceId: string, id: string) {
    return this.runChecks(await this.find(workspaceId, id));
  }

  async rotateToken(workspaceId: string, id: string, accessToken: string) {
    const connection = await this.find(workspaceId, id);
    const [updated] = await this.db
      .update(waConnections)
      .set({ tokenCiphertext: this.crypto.encrypt(accessToken), tokenLast4: accessToken.slice(-4) })
      .where(eq(waConnections.id, connection.id))
      .returning();
    return this.runChecks(updated!);
  }

  async disconnect(workspaceId: string, id: string) {
    const connection = await this.find(workspaceId, id);
    await this.setStatus(connection.id, 'disconnected');
  }

  async setStatus(id: string, status: Connection['status']) {
    await this.db.update(waConnections).set({ status }).where(eq(waConnections.id, id));
  }

  async markWebhookVerified(id: string) {
    await this.db.update(waConnections).set({ webhookVerifiedAt: new Date() }).where(eq(waConnections.id, id));
  }

  async touchWebhook(id: string) {
    await this.db.update(waConnections).set({ lastWebhookAt: new Date() }).where(eq(waConnections.id, id));
  }

  async setQuality(id: string, qualityRating: string) {
    await this.db.update(waConnections).set({ qualityRating }).where(eq(waConnections.id, id));
  }

  /** Runs the connection tests and stores each as pass or fail with its fix (CON-03). */
  private async runChecks(connection: Connection) {
    const client = this.meta.for(this.credentials(connection));
    const checks: ConnectionCheck[] = [];
    const update: Partial<Connection> = { lastCheckedAt: new Date() };
    const reason = (e: unknown) => (e instanceof MetaApiError ? e.message : 'Could not reach Meta. Try again in a minute.');

    try {
      const token = await client.debugToken();
      const missing = REQUIRED_SCOPES.filter((scope) => !token.scopes.includes(scope));
      const ok = token.valid && missing.length === 0;
      checks.push({
        key: 'token',
        label: 'Access token',
        ok,
        detail: ok ? 'Valid, with messaging and management permissions.' : !token.valid ? 'Meta says this token is not valid.' : `Missing permissions: ${missing.join(', ')}.`,
        fix: ok ? undefined : 'Generate a non-expiring system-user token with whatsapp_business_messaging and whatsapp_business_management, then use Rotate token.',
      });
    } catch (e) {
      checks.push({ key: 'token', label: 'Access token', ok: false, detail: reason(e), fix: 'Check the app ID, app secret and token, then use Rotate token.' });
    }

    try {
      const phone = await client.getPhoneNumber();
      Object.assign(update, {
        displayPhone: phone.displayPhoneNumber,
        verifiedName: phone.verifiedName,
        nameStatus: phone.nameStatus,
        qualityRating: phone.qualityRating,
        messagingLimit: phone.messagingLimit,
      });
      checks.push({ key: 'phone', label: 'Phone number', ok: true, detail: `${phone.displayPhoneNumber} · ${phone.verifiedName}` });
    } catch (e) {
      checks.push({ key: 'phone', label: 'Phone number', ok: false, detail: reason(e), fix: 'Check the phone number ID in WhatsApp Manager → API setup, and that the system user has access to it.' });
    }

    try {
      const waba = await client.getWaba();
      checks.push({ key: 'waba', label: 'WhatsApp Business Account', ok: true, detail: waba.name });
      await client.subscribeApp().catch(() => undefined);
    } catch (e) {
      checks.push({ key: 'waba', label: 'WhatsApp Business Account', ok: false, detail: reason(e), fix: 'Check the WABA ID and assign the account to your system user.' });
    }

    // The handshake may have landed while the checks above ran.
    const fresh = (await this.findById(connection.id))!;
    const webhookOk = fresh.webhookVerifiedAt != null;
    checks.push({
      key: 'webhook',
      label: 'Webhook',
      ok: webhookOk,
      detail: webhookOk ? 'Meta verified the callback URL.' : 'Waiting for Meta to verify the callback URL.',
      fix: webhookOk ? undefined : 'Paste the callback URL and verify token into your Meta app → WhatsApp → Configuration, then test again.',
    });

    const apiOk = checks.filter((c) => c.key !== 'webhook').every((c) => c.ok);
    const [updated] = await this.db
      .update(waConnections)
      .set({ ...update, checks, status: apiOk ? 'active' : 'pending' })
      .where(eq(waConnections.id, connection.id))
      .returning();

    // Template sync is manual in the queue-free MVP; use the Sync action on the Templates page.
    return this.detail(updated!);
  }
}
