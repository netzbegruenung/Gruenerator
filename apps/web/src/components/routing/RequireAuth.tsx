import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAuthBootstrap } from '../../hooks/useAuthBootstrapped';
import { useAuthStore } from '../../stores/authStore';

import AuthSplash from './AuthSplash';

interface RequireAuthProps {
  /** The route opted out of login (`public: true` in `config/routes.ts`). */
  isPublic: boolean;
  children: ReactNode;
}

/**
 * The single auth gate for the whole app.
 *
 *   - public route        → children            (guests and members alike)
 *   - !bootstrapped       → <AuthSplash />     (we don't know yet)
 *   - authenticated       → children            (render the protected route)
 *   - guest (probe ok)    → /login?redirectTo=<current>
 *   - guest (probe error) → <AuthSplash />     (server unreachable — don't bounce)
 *
 * Public routes (legal pages, login UI, shares) pass through this component
 * too instead of being mounted bare: with the same component around every page,
 * React keeps the layout inside mounted when moving between a public and a
 * protected route (Workplace ↔ `/office/:id`).
 *
 * Both the bootstrap signal AND `isAuthenticated` are read from the single
 * `authStatus` React Query via `useAuthBootstrap()`, not from a mirrored
 * Zustand flag — see that hook for why. `isLoggingOut` stays on the store: it
 * is a transient action-flag, not a cached truth.
 */
const RequireAuth = ({ isPublic, children }: RequireAuthProps) => {
  const isLoggingOut = useAuthStore((s) => s.isLoggingOut);
  const { isBootstrapped, isError, isAuthenticated } = useAuthBootstrap();
  const location = useLocation();

  if (isPublic) return children;

  // During logout the store may momentarily show authenticated from stale
  // cache before clearAuth runs. Render the page so the logout flow can
  // complete its own navigation to `/`.
  if (isLoggingOut) return children;

  if (!isBootstrapped) return <AuthSplash />;

  if (!isAuthenticated) {
    // The session probe errored (server unreachable) and there's no cached
    // session to fall back on. Redirecting to `/login` is misleading — login
    // can't reach the server either, and it would strand the user with a
    // `redirectTo` they never asked for. Hold the splash; the query's
    // refetchOnReconnect / refetchOnWindowFocus recovers once the server is
    // back. A `success` answer of "guest" still falls through to the redirect.
    if (isError) return <AuthSplash />;

    const currentPath = location.pathname + location.search;
    return <Navigate to={`/login?redirectTo=${encodeURIComponent(currentPath)}`} replace />;
  }

  return children;
};

export default RequireAuth;
