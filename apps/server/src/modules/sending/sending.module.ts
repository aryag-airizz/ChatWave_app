import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { ContactsModule } from '../contacts/contacts.module';
import { MediaModule } from '../media/media.module';
import { TemplatesModule } from '../templates/templates.module';
import { DeliveryService } from './delivery.service';
import { SendingController } from './sending.controller';
import { SendingService } from './sending.service';
import { SchedulerService } from './scheduler.service';

/** The sending engine: direct API-to-Meta delivery and status tracking. */
@Module({
  imports: [ConnectionsModule, ContactsModule, TemplatesModule, MediaModule],
  controllers: [SendingController],
  providers: [SendingService, DeliveryService, SchedulerService],
  exports: [SendingService, DeliveryService, SchedulerService],
})
export class SendingModule {}
