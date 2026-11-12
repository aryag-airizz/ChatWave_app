import { Module } from '@nestjs/common';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { ConnectionsModule } from '../connections/connections.module';
import { ContactsModule } from '../contacts/contacts.module';
import { MediaModule } from '../media/media.module';
import { SendingModule } from '../sending/sending.module';
import { TemplatesModule } from '../templates/templates.module';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';

/** Conversations: inbound messages, the 24-hour window and replies. */
@Module({
  imports: [ConnectionsModule, ContactsModule, CampaignsModule, SendingModule, TemplatesModule, MediaModule],
  controllers: [InboxController],
  providers: [InboxService],
  exports: [InboxService],
})
export class InboxModule {}
