import { Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, Post, Query, Req, UnauthorizedException, type RawBodyRequest } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { CryptoService } from '../../kernel/crypto/crypto.service';
import { ConnectionsService } from '../connections/connections.service';
import { WebhooksService } from './webhooks.service';

/** Public webhook ingress for manually connected numbers: one URL per connection (WHK-01). */
@Controller('webhooks/meta')
export class WebhooksController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly crypto: CryptoService,
    private readonly webhooks: WebhooksService,
  ) {}

  private async connection(pathId: string) {
    const connection = await this.connections.findByWebhookPath(pathId);
    if (!connection) throw new NotFoundException();
    return connection;
  }

  /** Meta's verification handshake when the callback URL is saved. */
  @Get(':pathId')
  async verify(
    @Param('pathId') pathId: string,
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ) {
    const connection = await this.connection(pathId);
    const expected = Buffer.from(this.crypto.decrypt(connection.verifyTokenCiphertext));
    const received = Buffer.from(token ?? '');
    if (mode !== 'subscribe' || expected.length !== received.length || !timingSafeEqual(expected, received))
      throw new ForbiddenException('Verify token does not match');
    await this.connections.markWebhookVerified(connection.id);
    return challenge ?? '';
  }

  @Post(':pathId')
  @HttpCode(200)
  async receive(@Param('pathId') pathId: string, @Req() request: RawBodyRequest<FastifyRequest>) {
    const connection = await this.connection(pathId);
    const signature = request.headers['x-hub-signature-256'];
    const appSecret = this.crypto.decrypt(connection.appSecretCiphertext);
    if (!request.rawBody || !this.crypto.verifyMetaSignature(request.rawBody, typeof signature === 'string' ? signature : undefined, appSecret))
      throw new UnauthorizedException('Invalid signature');
    await this.webhooks.ingest(connection, request.body as Record<string, unknown>);
    return 'EVENT_RECEIVED';
  }
}
