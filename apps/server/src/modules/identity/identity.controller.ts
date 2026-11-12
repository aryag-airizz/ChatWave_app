import {
  createWorkspaceSchema,
  inviteMemberSchema,
  sendingSwitchSchema,
  updateMemberSchema,
  updateWorkspaceSchema,
  type CreateWorkspaceInput,
  type InviteMemberInput,
  type UpdateWorkspaceInput,
} from '@chatwave/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { API } from '../../kernel/http/api';
import { ZodPipe } from '../../kernel/http/zod.pipe';
import { SessionGuard, WorkspaceGuard } from './guards';
import { IdentityService } from './identity.service';
import { Ctx, CurrentUser, Requires, type AuthUser, type RequestContext } from './request-context';

@Controller(API)
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.identity.me(user);
  }

  @Post('workspaces')
  @UseGuards(SessionGuard)
  createWorkspace(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createWorkspaceSchema)) body: CreateWorkspaceInput) {
    return this.identity.createWorkspace(user, body);
  }

  @Get('workspace')
  @UseGuards(WorkspaceGuard)
  getWorkspace(@Ctx() ctx: RequestContext) {
    return this.identity.getWorkspace(ctx.workspaceId);
  }

  @Patch('workspace')
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  updateWorkspace(@Ctx() ctx: RequestContext, @Body(new ZodPipe(updateWorkspaceSchema)) body: UpdateWorkspaceInput) {
    return this.identity.updateWorkspace(ctx.workspaceId, body);
  }

  @Post('workspace/sending')
  @HttpCode(200)
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  setSending(@Ctx() ctx: RequestContext, @Body(new ZodPipe(sendingSwitchSchema)) body: { paused: boolean }) {
    return this.identity.setSendingPaused(ctx.workspaceId, body.paused);
  }

  @Get('members')
  @UseGuards(WorkspaceGuard)
  listMembers(@Ctx() ctx: RequestContext) {
    return this.identity.listMembers(ctx.workspaceId);
  }

  @Post('invitations')
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  invite(@Ctx() ctx: RequestContext, @Body(new ZodPipe(inviteMemberSchema)) body: InviteMemberInput) {
    return this.identity.invite(ctx, body);
  }

  @Delete('invitations/:id')
  @HttpCode(204)
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  cancelInvitation(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.cancelInvitation(ctx.workspaceId, id);
  }

  @Patch('members/:id')
  @HttpCode(204)
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  updateMember(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateMemberSchema)) body: { role: 'admin' | 'campaign_manager' | 'agent' | 'viewer' },
  ) {
    return this.identity.updateMemberRole(ctx.workspaceId, id, body.role);
  }

  @Delete('members/:id')
  @HttpCode(204)
  @UseGuards(WorkspaceGuard)
  @Requires('members.manage')
  removeMember(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.removeMember(ctx, id);
  }
}
