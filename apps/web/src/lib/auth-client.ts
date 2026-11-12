import { createAuthClient } from 'better-auth/react';

/** Talks to Better Auth at /api/auth on this origin (proxied to the API). */
export const authClient = createAuthClient();
