import { type QueryClient } from '@tanstack/react-query';

import { authStatusQueryOptions } from '../../hooks/useAuth';
import { useAuthStore } from '../../stores/authStore';
import { type DesktopUser } from '../../utils/desktopAuth';

import { getLastConfirmedProfile } from './instantAuthCache';

/**
 * Lets the desktop app start signed in from the session stored on disk, while the
 * server is still being asked. The route guards read the query and everything else
 * reads the store, so both are filled, the store as unconfirmed.
 *
 * Seeded is the profile the server confirmed last, not the stored user, for two
 * reasons: the stored user is the row of the login day, and the confirmed profile is
 * removed as soon as the server ends the session. The stored token is not, so
 * seeding from it would sign a dead session in again after every redirect to /login.
 *
 * An answer that is already there wins, "guest" included. A profile without consent
 * or country waits for the server too: either may have been given since, and the
 * seed would flash its dialog.
 */
export function seedRestoredSession(queryClient: QueryClient, storedUser: DesktopUser): void {
  const { queryKey } = authStatusQueryOptions;
  const answered =
    queryClient.getQueryData(queryKey) !== undefined || useAuthStore.getState().hasServerConfirmed;
  const user = getLastConfirmedProfile();

  if (
    !answered &&
    user?.id === storedUser.id &&
    user.ai_consent_at != null &&
    user.locale != null
  ) {
    queryClient.setQueryData(queryKey, { isAuthenticated: true, user });
    useAuthStore.getState().setAuthState({ user, isAuthenticated: true, serverConfirmed: false });
  }

  // Joins the request AuthBootstrap has usually started already.
  void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
}
