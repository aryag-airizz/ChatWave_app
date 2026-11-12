import type { AdminCreateWorkspaceInput } from '@chatwave/contracts';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { IdentityService } from '../identity/identity.service';
import type { AuthUser } from '../identity/request-context';
import { invitations, workspaces } from '../identity/schema';
import { NotificationsService } from '../notifications/notifications.service';

export interface AdminWorkspaceRow {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  sending_paused: boolean;
  created_at: string;
  owner_email: string | null;
  pending_owner: string | null;
  members: number;
  numbers: number;
  worst_quality: string | null;
  contacts: number;
  messages_this_month: number;
  last_activity: string | null;
}

/** AIRIZZ's view across all workspaces: onboarding and supervision for the pilot (ADM-01, ADM-02, ADM-06). */
@Injectable()
export class AdminService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly identity: IdentityService,
    private readonly notifications: NotificationsService,
  ) {}

  async listWorkspaces() {
    const result = await this.db.execute<AdminWorkspaceRow & Record<string, unknown>>(sql`
      select w.id, w.name, w.status, w.sending_paused, w.created_at,
        (select u.email from memberships m join "user" u on u.id = m.user_id where m.workspace_id = w.id and m.role = 'owner' limit 1) as owner_email,
        (select i.email from invitations i where i.workspace_id = w.id and i.role = 'owner' and i.accepted_at is null limit 1) as pending_owner,
        (select count(*)::int from memberships m where m.workspace_id = w.id) as members,
        (select count(*)::int from wa_connections c where c.workspace_id = w.id and c.status <> 'disconnected') as numbers,
        (select case when bool_or(c.quality_rating = 'RED') then 'RED' when bool_or(c.quality_rating = 'YELLOW') then 'YELLOW' when bool_or(c.quality_rating = 'GREEN') then 'GREEN' end
           from wa_connections c where c.workspace_id = w.id and c.status <> 'disconnected') as worst_quality,
        (select count(*)::int from contacts c where c.workspace_id = w.id) as contacts,
        (select count(*)::int from messages m where m.workspace_id = w.id and m.direction = 'out' and m.status in ('sent', 'delivered', 'read') and m.created_at >= date_trunc('month', now())) as messages_this_month,
        (select max(m.created_at) from messages m where m.workspace_id = w.id) as last_activity
      from workspaces w
      order by w.created_at desc`);
    return result.rows;
  }

  /** Creates a workspace for a pilot customer and invites its owner, who joins on first sign-in. */
  async createWorkspace(admin: AuthUser, input: AdminCreateWorkspaceInput) {
    const workspace = await this.identity.createWorkspaceFor(input.name, input.timezone);
    await this.db.insert(invitations).values({ workspaceId: workspace.id, email: input.ownerEmail, role: 'owner', invitedBy: admin.id });
    return workspace;
  }

  /** Suspends a workspace for policy abuse: all sending stops at once, the data stays (ADM-06). */
  async setSuspended(workspaceId: string, suspended: boolean) {
    const [workspace] = await this.db
      .update(workspaces)
      .set({ status: suspended ? 'suspended' : 'active' })
      .where(eq(workspaces.id, workspaceId))
      .returning();
    if (!workspace) throw new NotFoundException('Workspace not found');
    // Queue-free MVP: suspension state is enforced at send time; no worker backlog is resumed.
    await this.notifications.notifyRole(workspaceId, 'members.manage', {
      kind: 'workspace',
      title: suspended ? 'Sending is suspended for this workspace' : 'Sending is allowed again',
      body: suspended ? 'AIRIZZ has paused all sending from this workspace. Contact support to resolve it.' : 'The suspension was lifted and waiting messages are going out.',
      href: '/dashboard',
    });
    return workspace;
  }
}
