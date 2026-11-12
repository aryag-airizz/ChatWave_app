import { createConnectionSchema, rotateTokenSchema, type CreateConnectionInput } from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { ConnectionsService } from './connections.service';

@Controller(`${API}/connections`)
@UseGuards(WorkspaceGuard)
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.connections.list(ctx.workspaceId);
  }

  @Post()
  @Requires('connections.manage')
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createConnectionSchema)) body: CreateConnectionInput) {
    return this.connections.create(ctx.workspaceId, body);
  }

  @Get(':id')
  @Requires('connections.manage')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.connections.get(ctx.workspaceId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  @Requires('connections.manage')
  test(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.connections.test(ctx.workspaceId, id);
  }

  @Post(':id/rotate-token')
  @HttpCode(200)
  @Requires('connections.manage')
  rotate(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(rotateTokenSchema)) body: { accessToken: string },
  ) {
    return this.connections.rotateToken(ctx.workspaceId, id, body.accessToken);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requires('connections.manage')
  disconnect(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.connections.disconnect(ctx.workspaceId, id);
  }
}
