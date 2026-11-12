import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { and, eq, isNull } from 'drizzle-orm';
import { env } from '../../kernel/config/env';
import type { Database } from '../../kernel/db/db.module';
import { account, invitations, session, user, verification } from './schema';

export const AUTH = Symbol('AUTH');
export type Auth = ReturnType<typeof createAuth>;

export function createAuth(db: Database) {
  return betterAuth({
    // The browser reaches the API through the web app's /api proxy, so cookies are first-party.
    baseURL: env.APP_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(db, { provider: 'pg', schema: { user, session, account, verification } }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    databaseHooks: {
      user: {
        create: {
          // P1 sign-up is by invitation only (IAM-01).
          before: async (newUser) => {
            if (env.ALLOW_OPEN_SIGNUP) return;
            const [invite] = await db
              .select({ id: invitations.id })
              .from(invitations)
              .where(and(eq(invitations.email, newUser.email.toLowerCase()), isNull(invitations.acceptedAt)))
              .limit(1);
            if (!invite)
              throw new APIError('FORBIDDEN', {
                message: 'ChatWave is invitation-only for now. Ask your workspace owner to invite this email.',
              });
          },
        },
      },
    },
  });
}
