import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { InboxModule } from '../inbox/inbox.module';
import { SendingModule } from '../sending/sending.module';
import { TemplatesModule } from '../templates/templates.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

/** Webhook ingress and processing for Meta events. */
@Module({
  imports: [ConnectionsModule, InboxModule, SendingModule, TemplatesModule],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
