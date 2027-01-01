import { type ComponentType } from 'react';

import withAuthRequired from '../components/common/LoginRequired/withAuthRequired';
import NotFound from '../components/pages/NotFound';
import { isGranted, useEarlyAccess } from '../features/next/useEarlyAccess';
import { useAuthStore } from '../stores/authStore';

import { servesPath } from './product';

/**
 * Web visibility gate for Sites. Authority stays on the server
 * (`requireSitesAccess`); this only hides entry points. Who may see them is the
 * server's answer (`useEarlyAccess`), for instance admins without asking. Until
 * it is there, the unlock in the session counts, so the menu does not jump.
 * A product without the Sites pages shows no entry point to anyone, admins
 * included.
 */
export const SITES_PATH_PREFIX = '/sites';

export const isSitesPath = (path: string): boolean =>
  path === SITES_PATH_PREFIX || path.startsWith(`${SITES_PATH_PREFIX}/`);

function useSitesAccess(): { allowed: boolean; isLoading: boolean } {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true);
  const isUnlocked = useAuthStore((s) => s.user?.sites_unlocked === true);
  const { data, isLoading } = useEarlyAccess(!isAdmin);
  const mayUse = isAdmin || (data ? isGranted(data, 'sites') : isUnlocked);
  return { allowed: servesPath(SITES_PATH_PREFIX) && mayUse, isLoading };
}

export const useCanSeeSites = (): boolean => useSitesAccess().allowed;

/** Wraps a Sites page: non-entitled accounts get the normal not-found page. */
export function withSitesGate<P extends Record<string, unknown>>(Page: ComponentType<P>) {
  const Gated = (props: P) => {
    const { allowed, isLoading } = useSitesAccess();
    if (allowed) return <Page {...props} />;
    // Not found only once that is certain, or an unlock would flash the wrong page.
    return isLoading ? null : <NotFound />;
  };
  // Signed out, nobody can tell yet: the link in the unlock mail leads to the sign-in.
  return withAuthRequired(Gated);
}
