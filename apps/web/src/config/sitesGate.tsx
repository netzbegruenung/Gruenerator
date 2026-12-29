import { type ComponentType } from 'react';

import withAuthRequired from '../components/common/LoginRequired/withAuthRequired';
import NotFound from '../components/pages/NotFound';
import { useEarlyAccess } from '../features/next/useEarlyAccess';
import { useAuthStore } from '../stores/authStore';

import { servesPath } from './product';

/**
 * Web visibility gate for Sites. Authority stays on the server
 * (`requireSitesAccess`, `sitesEntitlement.ts`); this only hides entry points.
 * Unlocked accounts and instance admins (`is_admin`) may see it. Strict
 * `=== true`: a missing field on a stale persisted user means "no". A product
 * without the Sites pages shows no entry point to anyone, admins included.
 */
export const SITES_PATH_PREFIX = '/sites';

export const isSitesPath = (path: string): boolean =>
  path === SITES_PATH_PREFIX || path.startsWith(`${SITES_PATH_PREFIX}/`);

function useSitesAccess(): { allowed: boolean; isLoading: boolean } {
  const isUnlocked = useAuthStore(
    (s) => s.user?.sites_unlocked === true || s.user?.is_admin === true
  );
  // The session lags behind an unlock by minutes; „Next“ knows at once.
  const { data: entries, isLoading } = useEarlyAccess(!isUnlocked);
  const isGranted =
    entries?.some(({ feature, status }) => feature === 'sites' && status === 'granted') ?? false;
  return { allowed: servesPath(SITES_PATH_PREFIX) && (isUnlocked || isGranted), isLoading };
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
