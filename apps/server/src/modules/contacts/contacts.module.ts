import { Module } from '@nestjs/common';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';
import { ImportsService } from './imports.service';

/** Contacts, tags, file imports with consent, and the suppression list. */
@Module({
  controllers: [ContactsController],
  providers: [ContactsService, ImportsService],
  exports: [ContactsService, ImportsService],
})
export class ContactsModule {}
