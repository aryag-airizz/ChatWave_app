import { alertRuleSchema, type AlertRuleInput } from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { NotificationsService } from './notifications.service';

@Controller(API)
@UseGuards(WorkspaceGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  list(@Ctx() ctx: RequestContext) {
    return this.notifications.list(ctx.workspaceId, ctx.user.id);
  }

  @Post('notifications/read')
  @HttpCode(204)
  markRead(@Ctx() ctx: RequestContext) {
    return this.notifications.markAllRead(ctx.workspaceId, ctx.user.id);
  }

  @Get('alert-rules')
  listRules(@Ctx() ctx: RequestContext) {
    return this.notifications.listRules(ctx.workspaceId);
  }

  @Post('alert-rules')
  @Requires('members.manage')
  createRule(@Ctx() ctx: RequestContext, @Body(new ZodPipe(alertRuleSchema)) body: AlertRuleInput) {
    return this.notifications.createRule(ctx.workspaceId, body);
  }

  @Put('alert-rules/:id')
  @Requires('members.manage')
  updateRule(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(alertRuleSchema)) body: AlertRuleInput) {
    return this.notifications.updateRule(ctx.workspaceId, id, body);
  }

  @Delete('alert-rules/:id')
  @HttpCode(204)
  @Requires('members.manage')
  removeRule(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.removeRule(ctx.workspaceId, id);
  }
}
