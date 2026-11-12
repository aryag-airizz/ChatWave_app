import { templateDraftSchema, validateTemplate, type TemplateDraft } from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { TemplatesService } from './templates.service';

@Controller(`${API}/templates`)
@UseGuards(WorkspaceGuard)
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query('status') status?: string, @Query('connectionId') connectionId?: string) {
    return this.templates.list(ctx.workspaceId, { status: status || undefined, connectionId: connectionId || undefined });
  }

  @Post('validate')
  @HttpCode(200)
  validate(@Body(new ZodPipe(templateDraftSchema)) body: TemplateDraft) {
    return { issues: validateTemplate(body) };
  }

  @Post('sync')
  @HttpCode(200)
  @Requires('content.manage')
  async sync(@Ctx() ctx: RequestContext, @Body('connectionId', ParseUUIDPipe) connectionId: string) {
    await this.templates.requestSync(ctx.workspaceId, connectionId);
    return { synced: true };
  }

  @Post()
  @Requires('content.manage')
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(templateDraftSchema)) body: TemplateDraft) {
    return this.templates.create(ctx.workspaceId, ctx.user.id, body);
  }

  @Get(':id')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(ctx.workspaceId, id);
  }

  @Patch(':id')
  @Requires('content.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(templateDraftSchema)) body: TemplateDraft) {
    return this.templates.update(ctx.workspaceId, id, body);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @Requires('content.manage')
  submit(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.submit(ctx.workspaceId, id);
  }

  @Post(':id/duplicate')
  @Requires('content.manage')
  duplicate(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.duplicate(ctx.workspaceId, ctx.user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requires('content.manage')
  remove(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.remove(ctx.workspaceId, id);
  }
}
