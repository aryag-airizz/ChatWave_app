import { Global, Injectable, Module } from '@nestjs/common';
import { env } from '../config/env';
import { HttpMetaGraphClient } from './http-meta.client';
import { MetaCredentials, MetaGraphClient } from './meta.types';
import { MockMetaGraphClient } from './mock-meta.client';

@Injectable()
export class MetaGraphFactory {
  readonly isMock = env.META_MODE === 'mock';

  for(creds: MetaCredentials): MetaGraphClient {
    return this.isMock ? new MockMetaGraphClient(creds) : new HttpMetaGraphClient(creds);
  }

  /** Only available in mock mode: lets the app simulate a contact replying. */
  mock(creds: MetaCredentials): MockMetaGraphClient | null {
    return this.isMock ? new MockMetaGraphClient(creds) : null;
  }
}

@Global()
@Module({ providers: [MetaGraphFactory], exports: [MetaGraphFactory] })
export class MetaGraphModule {}
