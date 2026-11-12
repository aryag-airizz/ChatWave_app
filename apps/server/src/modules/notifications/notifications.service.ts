import { alertMatches, can, type AlertRuleInput, type Capability, type InboundEvent, type Role } from '@chatwave/contracts';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { DB, type Database } from '../../kernel/db/db.module';
import { memberships } from '../identity/schema';
import { alertDeliveries, alertRules, notifications } from './schema';

export interface Notice {
  kind: string;
  title: string;
  body?: string | null;
  href?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(@Inject(DB) private readonly db: Database) {}

  async notifyUsers(workspaceId: string, userIds: string[], notice: Notice) {
    if (userIds.length === 0) return;
    await this.db.insert(notifications).values(userIds.map((userId) => ({ workspaceId, userId, ...notice })));
  }

  /** Tells every member whose role holds the capability. Never throws: a notice must not break the work that caused it. */
  async notifyRole(workspaceId: string, capability: Capability, notice: Notice) {
    try {
      const members = await this.db.select({ userId: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.workspaceId, workspaceId));
      await this.notifyUsers(workspaceId, members.filter((m) => can(m.role as Role, capability)).map((m) => m.userId), notice);
    } catch (error) {
      this.logger.warn(`Notice "${notice.title}" was not stored: ${error instanceof Error ? error.message : error}`);
    }
  }

  async list(workspaceId: string, userId: string) {
    const mine = and(eq(notifications.workspaceId, workspaceId), eq(notifications.userId, userId));
    const [items, [unread]] = await Promise.all([
      this.db.select().from(notifications).where(mine).orderBy(desc(notifications.createdAt)).limit(30),
      this.db.select({ n: count() }).from(notifications).where(and(mine, isNull(notifications.readAt))),
    ]);
    return { items, unread: unread?.n ?? 0 };
  }

  async markAllRead(workspaceId: string, userId: string) {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.userId, userId), isNull(notifications.readAt)));
  }

  // --- Alert rules ---------------------------------------------------------

  listRules(workspaceId: string) {
    return this.db.select().from(alertRules).where(eq(alertRules.workspaceId, workspaceId)).orderBy(alertRules.createdAt);
  }

  private async assertMembers(workspaceId: string, userIds: string[]) {
    const rows = await this.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, userIds)));
    if (rows.length !== new Set(userIds).size) throw new BadRequestException('Alerts can only go to members of this workspace');
  }

  async createRule(workspaceId: string, input: AlertRuleInput) {
    await this.assertMembers(workspaceId, input.recipientIds);
    const [rule] = await this.db.insert(alertRules).values({ ...input, workspaceId }).returning();
    return rule!;
  }

  async updateRule(workspaceId: string, id: string, input: AlertRuleInput) {
    await this.assertMembers(workspaceId, input.recipientIds);
    const [rule] = await this.db
      .update(alertRules)
      .set(input)
      .where(and(eq(alertRules.id, id), eq(alertRules.workspaceId, workspaceId)))
      .returning();
    if (!rule) throw new NotFoundException('Alert rule not found');
    return rule;
  }

  async removeRule(workspaceId: string, id: string) {
    await this.db.delete(alertRules).where(and(eq(alertRules.id, id), eq(alertRules.workspaceId, workspaceId)));
  }

  /**
   * Runs the workspace's alert rules against an inbound message and notifies the
   * chosen teammates, at most once per contact per throttle period (INB-05).
   */
  async evaluateInbound(input: { workspaceId: string; contactId: string; contactName: string; conversationId: string; event: InboundEvent }) {
    const rules = await this.db.select().from(alertRules).where(and(eq(alertRules.workspaceId, input.workspaceId), eq(alertRules.enabled, true)));
    for (const rule of rules) {
      if (!alertMatches(rule, input.event)) continue;
      if (rule.throttleMinutes > 0) {
        const since = new Date(Date.now() - rule.throttleMinutes * 60_000);
        const [recent] = await this.db
          .select({ id: alertDeliveries.id })
          .from(alertDeliveries)
          .where(and(eq(alertDeliveries.ruleId, rule.id), eq(alertDeliveries.contactId, input.contactId), gt(alertDeliveries.createdAt, since)))
          .limit(1);
        if (recent) continue;
      }
      await this.db.insert(alertDeliveries).values({ ruleId: rule.id, contactId: input.contactId });
      // Recipients who have since left the workspace are dropped.
      const current = await this.db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.workspaceId, input.workspaceId), inArray(memberships.userId, rule.recipientIds)));
      await this.notifyUsers(input.workspaceId, current.map((m) => m.userId), {
        kind: 'alert',
        title: `${input.contactName} replied`,
        body: `${rule.name}: “${input.event.text.slice(0, 120)}”`,
        href: `/inbox?c=${input.conversationId}`,
      });
    }
  }
}
