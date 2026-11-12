import { can, type Capability, type Role } from '@chatwave/contracts';
import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import { and, eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { env } from '../../kernel/config/env';
import { DB, type Database } from '../../kernel/db/db.module';
import { AUTH, type Auth } from './auth';
import { REQUIRES } from './request-context';
import { memberships, workspaces } from './schema';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Requires a signed-in user. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTH) protected readonly auth: Auth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new UnauthorizedException('Sign in to continue');
    request.authUser = { id: session.user.id, email: session.user.email, name: session.user.name };
    return true;
  }
}

/**
 * Requires a signed-in member of the workspace named in `x-workspace-id`, and
 * the capability set with `@Requires`. Membership is read on every request, so
 * removing a member takes effect immediately (IAM-04).
 */
@Injectable()
export class WorkspaceGuard extends SessionGuard {
  constructor(
    @Inject(AUTH) auth: Auth,
    @Inject(DB) private readonly db: Database,
    private readonly reflector: Reflector,
  ) {
    super(auth);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const workspaceId = request.headers['x-workspace-id'];
    if (typeof workspaceId !== 'string' || !UUID_RE.test(workspaceId))
      throw new BadRequestException('Choose a workspace first');

    const [membership] = await this.db
      .select({ role: memberships.role, status: workspaces.status })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, request.authUser!.id)))
      .limit(1);
    // 404 rather than 403, so workspace IDs cannot be probed.
    if (!membership) throw new NotFoundException('Workspace not found');

    const role = membership.role as Role;
    const capability = this.reflector.getAllAndOverride<Capability | undefined>(REQUIRES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (capability && !can(role, capability))
      throw new ForbiddenException('Your role in this workspace does not allow that');

    request.ctx = { user: request.authUser!, workspaceId, role };
    return true;
  }
}

/** Requires a signed-in AIRIZZ platform admin. Everyone else gets a 404, so the console is not discoverable. */
@Injectable()
export class PlatformAdminGuard extends SessionGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (!env.PLATFORM_ADMIN_EMAILS.includes(request.authUser!.email.toLowerCase())) throw new NotFoundException();
    return true;
  }
}
