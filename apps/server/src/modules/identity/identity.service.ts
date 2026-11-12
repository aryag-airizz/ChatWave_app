import type { CreateWorkspaceInput, InviteMemberInput, Role, UpdateWorkspaceInput } from '@chatwave/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { env } from '../../kernel/config/env';
import { DB, type Database } from '../../kernel/db/db.module';
import type { AuthUser, RequestContext } from './request-context';
import { invitations, memberships, session, user, workspaces } from './schema';

const slugify = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'workspace'}-${randomBytes(3).toString('hex')}`;

@Injectable()
export class IdentityService {
  constructor(
    @Inject(DB) private readonly db: Database,
  ) {}

  /** The signed-in user and their workspaces. Also accepts any pending invitations for their email. */
  async me(authUser: AuthUser) {
    await this.acceptInvitations(authUser);
    const rows = await this.db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        timezone: workspaces.timezone,
        role: memberships.role,
        status: workspaces.status,
        sendingPaused: workspaces.sendingPaused,
      })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(eq(memberships.userId, authUser.id))
      .orderBy(workspaces.name);
    return {
      user: authUser,
      workspaces: rows,
      metaMode: env.META_MODE,
      platformAdmin: env.PLATFORM_ADMIN_EMAILS.includes(authUser.email.toLowerCase()),
    };
  }

  private async acceptInvitations(authUser: AuthUser) {
    const pending = await this.db
      .select()
      .from(invitations)
      .where(and(eq(invitations.email, authUser.email.toLowerCase()), isNull(invitations.acceptedAt)));
    for (const invite of pending) {
      await this.db.transaction(async (tx) => {
        await tx
          .insert(memberships)
          .values({ workspaceId: invite.workspaceId, userId: authUser.id, role: invite.role })
          .onConflictDoNothing();
        await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
      });
    }
  }

  /** Creates a workspace with no members yet; used when a platform admin sets one up for a customer. */
  async createWorkspaceFor(name: string, timezone: string) {
    const [workspace] = await this.db.insert(workspaces).values({ name, slug: slugify(name), timezone }).returning();
    return workspace!;
  }

  async createWorkspace(authUser: AuthUser, input: CreateWorkspaceInput) {
    return this.db.transaction(async (tx) => {
      const [workspace] = await tx
        .insert(workspaces)
        .values({ name: input.name, slug: slugify(input.name), timezone: input.timezone })
        .returning();
      await tx.insert(memberships).values({ workspaceId: workspace!.id, userId: authUser.id, role: 'owner' });
      return workspace!;
    });
  }

  async getWorkspace(workspaceId: string) {
    const [workspace] = await this.db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
    if (!workspace) throw new NotFoundException('Workspace not found');
    return workspace;
  }

  async updateWorkspace(workspaceId: string, input: UpdateWorkspaceInput) {
    const [workspace] = await this.db.update(workspaces).set(input).where(eq(workspaces.id, workspaceId)).returning();
    return workspace!;
  }

  /** The kill switch: stops new sends while paused (CMP-10). */
  async setSendingPaused(workspaceId: string, paused: boolean) {
    const [workspace] = await this.db.update(workspaces).set({ sendingPaused: paused }).where(eq(workspaces.id, workspaceId)).returning();
    // Queue-free MVP: unpausing affects future direct sends; campaign backlog requires explicit processing.
    return workspace!;
  }

  async listMembers(workspaceId: string) {
    const members = await this.db
      .select({
        id: memberships.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: memberships.role,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(memberships.workspaceId, workspaceId))
      .orderBy(memberships.createdAt);
    const pending = await this.db
      .select({ id: invitations.id, email: invitations.email, role: invitations.role, invitedAt: invitations.createdAt })
      .from(invitations)
      .where(and(eq(invitations.workspaceId, workspaceId), isNull(invitations.acceptedAt)))
      .orderBy(invitations.createdAt);
    return { members, invitations: pending };
  }

  async invite(ctx: RequestContext, input: InviteMemberInput) {
    const [existing] = await this.db
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.workspaceId, ctx.workspaceId), eq(user.email, input.email)))
      .limit(1);
    if (existing) throw new ConflictException('That person is already a member of this workspace');

    const [invite] = await this.db
      .insert(invitations)
      .values({ workspaceId: ctx.workspaceId, email: input.email, role: input.role, invitedBy: ctx.user.id })
      .onConflictDoUpdate({
        target: [invitations.workspaceId, invitations.email],
        set: { role: input.role, acceptedAt: null, invitedBy: ctx.user.id },
      })
      .returning();
    return invite!;
  }

  async cancelInvitation(workspaceId: string, invitationId: string) {
    await this.db
      .delete(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.workspaceId, workspaceId)));
  }

  private async findMember(workspaceId: string, membershipId: string) {
    const [member] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.id, membershipId), eq(memberships.workspaceId, workspaceId)))
      .limit(1);
    if (!member) throw new NotFoundException('Member not found');
    if (member.role === 'owner') throw new BadRequestException('The workspace owner cannot be changed here');
    return member;
  }

  async updateMemberRole(workspaceId: string, membershipId: string, role: Exclude<Role, 'owner'>) {
    await this.findMember(workspaceId, membershipId);
    await this.db.update(memberships).set({ role }).where(eq(memberships.id, membershipId));
  }

  async removeMember(ctx: RequestContext, membershipId: string) {
    const member = await this.findMember(ctx.workspaceId, membershipId);
    if (member.userId === ctx.user.id) throw new BadRequestException('You cannot remove yourself');
    await this.db.delete(memberships).where(eq(memberships.id, membershipId));
    // Sign them out everywhere if this was their only workspace.
    const [other] = await this.db.select({ id: memberships.id }).from(memberships).where(eq(memberships.userId, member.userId)).limit(1);
    if (!other) await this.db.delete(session).where(eq(session.userId, member.userId));
  }
}
