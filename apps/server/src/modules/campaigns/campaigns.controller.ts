import {
  createCampaignSchema,
  testSendSchema,
  updateCampaignSchema,
  updateStepSchema,
  type CreateCampaignInput,
  type UpdateCampaignInput,
  type UpdateStepInput,
} from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { CampaignsService } from './campaigns.service';

@Controller(`${API}/campaigns`)
@UseGuards(WorkspaceGuard)
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.campaigns.list(ctx.workspaceId);
  }

  @Post()
  @Requires('campaigns.manage')
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createCampaignSchema)) body: CreateCampaignInput) {
    return this.campaigns.create(ctx.workspaceId, ctx.user.id, body);
  }

  @Get(':id')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.get(ctx.workspaceId, id);
  }

  @Patch(':id')
  @Requires('campaigns.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateCampaignSchema)) body: UpdateCampaignInput) {
    return this.campaigns.update(ctx.workspaceId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requires('campaigns.manage')
  remove(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.remove(ctx.workspaceId, id);
  }

  @Post(':id/preview')
  @HttpCode(200)
  preview(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.preview(ctx.workspaceId, id);
  }

  @Post(':id/test-send')
  @HttpCode(200)
  @Requires('campaigns.manage')
  testSend(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(testSendSchema)) body: { phones: string[] }) {
    return this.campaigns.testSend(ctx.workspaceId, ctx.user.id, id, body.phones);
  }

  @Patch(':id/steps/:stepId')
  @Requires('campaigns.manage')
  updateStep(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stepId', ParseUUIDPipe) stepId: string,
    @Body(new ZodPipe(updateStepSchema)) body: UpdateStepInput,
  ) {
    return this.campaigns.updateStep(ctx.workspaceId, id, stepId, body);
  }

  @Post(':id/launch')
  @HttpCode(200)
  @Requires('campaigns.manage')
  launch(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.launch(ctx.workspaceId, id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  @Requires('campaigns.manage')
  pause(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.pause(ctx.workspaceId, id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @Requires('campaigns.manage')
  resume(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.resume(ctx.workspaceId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Requires('campaigns.manage')
  cancel(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.cancel(ctx.workspaceId, id);
  }
}
