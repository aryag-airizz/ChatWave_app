import { Global, Module } from '@nestjs/common';
import { DB, type Database } from '../../kernel/db/db.module';
import { AUTH, createAuth } from './auth';
import { PlatformAdminGuard, SessionGuard, WorkspaceGuard } from './guards';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';

/** Sign-in, workspaces, members and the guards every other module uses. */
@Global()
@Module({
  controllers: [IdentityController],
  providers: [
    { provide: AUTH, inject: [DB], useFactory: (db: Database) => createAuth(db) },
    IdentityService,
    SessionGuard,
    WorkspaceGuard,
    PlatformAdminGuard,
  ],
  exports: [AUTH, IdentityService, SessionGuard, WorkspaceGuard, PlatformAdminGuard],
})
export class IdentityModule {}
