'use client';

import { can as roleCan, type Capability, type Role } from '@chatwave/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { api, ApiError, getWorkspaceId, setWorkspaceId } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import type { Me, WorkspaceSummary } from '@/lib/types';

export const meKey = ['me'] as const;

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: () => api<Me>('/me'), retry: false, staleTime: 60_000 });
}

interface Session {
  user: Me['user'];
  workspace: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
  role: Role;
  /** True when Meta is simulated, so the app can offer test helpers. */
  mockMode: boolean;
  /** AIRIZZ staff with access to the platform admin console. */
  platformAdmin: boolean;
  can: (capability: Capability) => boolean;
  switchWorkspace: (id: string) => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}

/**
 * Gates the signed-in app: sends visitors to sign-in, new users to onboarding,
 * and scopes every API call to the active workspace.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me, error, isPending } = useMe();

  const unauthenticated = error instanceof ApiError && error.status === 401;
  const workspace = useMemo(() => {
    if (!me || me.workspaces.length === 0) return null;
    const stored = getWorkspaceId();
    return me.workspaces.find((w) => w.id === stored) ?? me.workspaces[0]!;
  }, [me]);

  // Keep the stored workspace in step before any workspace-scoped query runs.
  if (workspace && getWorkspaceId() !== workspace.id) setWorkspaceId(workspace.id);

  useEffect(() => {
    if (unauthenticated) router.replace('/sign-in');
    else if (me && me.workspaces.length === 0) router.replace('/onboarding');
  }, [unauthenticated, me, router]);

  const switchWorkspace = useCallback(
    (id: string) => {
      setWorkspaceId(id);
      queryClient.clear();
      router.push('/dashboard');
      router.refresh();
    },
    [queryClient, router],
  );

  const signOut = useCallback(async () => {
    await authClient.signOut();
    queryClient.clear();
    router.replace('/sign-in');
  }, [queryClient, router]);

  const session = useMemo<Session | null>(
    () =>
      me && workspace
        ? {
            user: me.user,
            workspace,
            workspaces: me.workspaces,
            role: workspace.role,
            mockMode: me.metaMode === 'mock',
            platformAdmin: me.platformAdmin,
            can: (capability) => roleCan(workspace.role, capability),
            switchWorkspace,
            signOut,
          }
        : null,
    [me, workspace, switchWorkspace, signOut],
  );

  if (error && !unauthenticated)
    return <div className="p-8 text-sm text-muted">ChatWave could not be reached. Check that the API is running, then reload.</div>;
  if (isPending || !session) return <PageLoader />;
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
