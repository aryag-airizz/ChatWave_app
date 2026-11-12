import { quickSendSchema, type QuickSendInput } from '@chatwave/contracts';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { SendingService } from './sending.service';

@Controller(API)
@UseGuards(WorkspaceGuard)
export class SendingController {
  constructor(private readonly sending: SendingService) {}

  @Post('quick-send')
  @HttpCode(200)
  @Requires('campaigns.manage')
  quickSend(@Ctx() ctx: RequestContext, @Body(new ZodPipe(quickSendSchema)) body: QuickSendInput) {
    return this.sending.quickSend(ctx.workspaceId, ctx.user.id, body);
  }
}
