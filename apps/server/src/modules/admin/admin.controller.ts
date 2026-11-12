import { adminCreateWorkspaceSchema, rateCardSchema, type AdminCreateWorkspaceInput, type RateCardInput } from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { PlatformAdminGuard } from '../identity/guards';
import { CurrentUser, type AuthUser } from '../identity/request-context';
import { RatesService } from '../rates/rates.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { AdminService } from './admin.service';

/** The platform admin console. Not scoped to a workspace: only AIRIZZ staff reach it. */
@Controller(`${API}/admin`)
@UseGuards(PlatformAdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly rates: RatesService,
    private readonly webhooks: WebhooksService,
  ) {}

  @Get('workspaces')
  workspaces() {
    return this.admin.listWorkspaces();
  }

  @Post('workspaces')
  createWorkspace(@CurrentUser() user: AuthUser, @Body(new ZodPipe(adminCreateWorkspaceSchema)) body: AdminCreateWorkspaceInput) {
    return this.admin.createWorkspace(user, body);
  }

  @Post('workspaces/:id/suspend')
  @HttpCode(200)
  suspend(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.setSuspended(id, true);
  }

  @Post('workspaces/:id/resume')
  @HttpCode(200)
  resume(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.setSuspended(id, false);
  }

  @Get('dead-letters')
  deadLetters() {
    return this.webhooks.deadLetters();
  }

  @Post('dead-letters/:id/replay')
  @HttpCode(200)
  replay(@Param('id', ParseUUIDPipe) id: string) {
    return this.webhooks.replay(id);
  }

  @Get('rate-cards')
  async rateCards() {
    return { current: await this.rates.current(), entries: await this.rates.list() };
  }

  @Post('rate-cards')
  createRate(@Body(new ZodPipe(rateCardSchema)) body: RateCardInput) {
    return this.rates.create(body);
  }

  @Delete('rate-cards/:id')
  @HttpCode(204)
  removeRate(@Param('id', ParseUUIDPipe) id: string) {
    return this.rates.remove(id);
  }
}
