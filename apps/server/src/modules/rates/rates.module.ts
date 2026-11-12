import { Global, Module } from '@nestjs/common';
import { RatesService } from './rates.service';

/** Meta rate card used for cost estimates. */
@Global()
@Module({ providers: [RatesService], exports: [RatesService] })
export class RatesModule {}
