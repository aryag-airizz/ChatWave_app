import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { ContactsModule } from '../contacts/contacts.module';
import { MediaModule } from '../media/media.module';
import { SendingModule } from '../sending/sending.module';
import { TemplatesModule } from '../templates/templates.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';

/** Campaign wizard drafts, pre-launch review, launch and lifecycle. */
@Module({
  imports: [ConnectionsModule, ContactsModule, TemplatesModule, MediaModule, SendingModule],
  controllers: [CampaignsController],
  providers: [CampaignsService],
  exports: [CampaignsService],
})
export class CampaignsModule {}
