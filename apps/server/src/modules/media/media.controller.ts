import '@fastify/multipart';
import { BadRequestException, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { API } from '../../kernel/http/api';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { MediaService } from './media.service';

@Controller(`${API}/media`)
@UseGuards(WorkspaceGuard)
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query('search') search?: string) {
    return this.media.list(ctx.workspaceId, search?.trim() || undefined);
  }

  @Post()
  @Requires('content.manage')
  async upload(@Ctx() ctx: RequestContext, @Req() request: FastifyRequest) {
    const file = await request.file().catch(() => undefined);
    if (!file) throw new BadRequestException('Choose an image to upload.');
    const bytes = await file.toBuffer().catch(() => {
      throw new BadRequestException('Images can be up to 5 MB.');
    });
    return this.media.upload(ctx.workspaceId, { name: file.filename, bytes });
  }

  @Delete(':id')
  @HttpCode(204)
  @Requires('content.manage')
  remove(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.remove(ctx.workspaceId, id);
  }
}
