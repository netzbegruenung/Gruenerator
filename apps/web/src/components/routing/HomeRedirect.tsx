import { Navigate } from 'react-router-dom';

import { useAuthBootstrap } from '../../hooks/useAuthBootstrapped';
import { useAuthStore } from '../../stores/authStore';
import { homePath } from '../../utils/startpage';

import AuthSplash from './AuthSplash';
import HeroSplash from './HeroSplash';

interface HomeRedirectProps {
  children: React.ReactNode;
}

/**
 * Special-cases the marketing startpage (`/`): authenticated users are sent
 * to `/start` (which opens their preferred tab), in the desktop app to the Workplace; guests see
 * the Startseite. This is the *only* route with guest-only semantics — every other public route renders the same for both
 * audiences (legal pages, public shares, the login UI itself).
 *
 * Splits responsibility cleanly: `RequireAuth` is "are you logged in or not,"
 * `HomeRedirect` is "where should logged-in users actually be." Keeps the
 * guard simple and the special case visible at the call site in RouteComponent.
 */
const HomeRedirect = ({ children }: HomeRedirectProps) => {
  const isLoggingOut = useAuthStore((s) => s.isLoggingOut);
  const { isBootstrapped, isAuthenticated } = useAuthBootstrap();

  if (isLoggingOut) return <>{children}</>;
  if (!isBootstrapped) return <HeroSplash fallback={<AuthSplash />} />;
  if (isAuthenticated) return <Navigate to={homePath()} replace />;
  return <>{children}</>;
};

export default HomeRedirect;
