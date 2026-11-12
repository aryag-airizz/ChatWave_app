import { Module } from '@nestjs/common';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

/** Platform admin console for AIRIZZ staff. */
@Module({
  imports: [WebhooksModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
