import { Module } from '@nestjs/common';
import { KernelModule } from './kernel/kernel.module';
import { AdminModule } from './modules/admin/admin.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { ConnectionsModule } from './modules/connections/connections.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { IdentityModule } from './modules/identity/identity.module';
import { InboxModule } from './modules/inbox/inbox.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RatesModule } from './modules/rates/rates.module';
import { SendingModule } from './modules/sending/sending.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

export const FEATURE_MODULES = [
  IdentityModule,
  NotificationsModule,
  RatesModule,
  ConnectionsModule,
  MediaModule,
  TemplatesModule,
  ContactsModule,
  CampaignsModule,
  SendingModule,
  InboxModule,
  WebhooksModule,
  AnalyticsModule,
  AdminModule,
];

/** The HTTP runtime: REST API and webhook ingress. */
@Module({ imports: [KernelModule, ...FEATURE_MODULES] })
export class AppModule {}
