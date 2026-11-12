import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { CryptoModule } from './crypto/crypto.module';
import { DbModule } from './db/db.module';
import { HealthController } from './health/health.controller';
import { MetaGraphModule } from './meta-graph/meta-graph.module';
import { StorageModule } from './storage/storage.module';

/** Shared infrastructure used by every module, in both runtimes. */
@Module({
  imports: [ConfigModule, DbModule, CryptoModule, StorageModule, MetaGraphModule],
  controllers: [HealthController],
})
export class KernelModule {}
