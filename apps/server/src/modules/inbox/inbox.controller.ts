import { noteSchema, sendReplySchema, updateConversationSchema, type SendReplyInput } from '@chatwave/contracts';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { WorkspaceGuard } from '../identity/guards';
import { Ctx, Requires, type RequestContext } from '../identity/request-context';
import { InboxService } from './inbox.service';

const simulateSchema = z.object({
  connectionId: z.string().uuid(),
  phone: z.string().trim().min(5),
  text: z.string().trim().min(1).max(1000),
  name: z.string().trim().max(80).optional(),
});

@Controller(`${API}/conversations`)
@UseGuards(WorkspaceGuard)
@Requires('inbox.reply')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query('state') state?: string, @Query('search') search?: string, @Query('mine') mine?: string) {
    return this.inbox.list(ctx.workspaceId, { state, search: search?.trim() || undefined, assigneeId: mine === 'true' ? ctx.user.id : undefined });
  }

  @Post('simulate')
  @HttpCode(202)
  simulate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(simulateSchema)) body: z.infer<typeof simulateSchema>) {
    return this.inbox.simulateInbound(ctx.workspaceId, body);
  }

  @Get(':id/messages')
  thread(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.thread(ctx.workspaceId, id);
  }

  @Post(':id/messages')
  reply(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(sendReplySchema)) body: SendReplyInput) {
    return this.inbox.reply(ctx, id, body);
  }

  @Post(':id/notes')
  @HttpCode(204)
  addNote(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(noteSchema)) body: { text: string }) {
    return this.inbox.addNote(ctx, id, body.text);
  }

  @Patch(':id')
  update(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateConversationSchema)) body: z.infer<typeof updateConversationSchema>) {
    return this.inbox.update(ctx.workspaceId, id, body);
  }
}
