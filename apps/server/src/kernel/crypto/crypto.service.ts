import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';

/**
 * AES-256-GCM encryption for tokens and app secrets (CON-05). The pilot uses a
 * master key from the environment; the `v1` prefix leaves room to move to KMS
 * envelope encryption without re-encrypting everything at once.
 */
@Injectable()
export class CryptoService {
  private readonly key = Buffer.from(env.ENCRYPTION_KEY, 'base64');

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64'))).join('.');
  }

  decrypt(ciphertext: string): string {
    const [version, iv, tag, data] = ciphertext.split('.');
    if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unreadable ciphertext');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  }

  sha256(value: string | Buffer): string {
    return createHash('sha256').update(value).digest('hex');
  }

  randomToken(bytes = 24): string {
    return randomBytes(bytes).toString('base64url');
  }

  /** Checks Meta's X-Hub-Signature-256 header against the raw request body (WHK-02). */
  verifyMetaSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
    if (!header?.startsWith('sha256=')) return false;
    const expected = Buffer.from(this.signMetaPayload(rawBody, appSecret));
    const received = Buffer.from(header);
    return expected.length === received.length && timingSafeEqual(expected, received);
  }

  signMetaPayload(rawBody: Buffer | string, appSecret: string): string {
    return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  }
}
