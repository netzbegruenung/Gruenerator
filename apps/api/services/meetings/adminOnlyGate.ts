import { isAdminByEmail } from '../../utils/adminEmails.js';
import { type UserProfile } from '../user/types.js';

/**
 * Gate: meetings and the calendar are for instance admins for now. To open the
 * feature up, set this to false and lift the gates the clients have of their own:
 * - web: the `meetings` row in `config/adminToolsGate.tsx`, `isAdmin` around the
 *   entry in `menuData.tsx`, and `useCanSeeAdminTools` in `App.tsx`,
 *   `ProjectPage.tsx` (project calendar), `MeetingIndicator.tsx` and
 *   `features/meetings/recorder/`
 * - app: `useHasProjectCalendar` (`components/meetings/useCalendar.ts`) and
 *   `toolTiles` (`components/tools/toolsConfig.ts`)
 */
export const MEETINGS_ADMIN_ONLY = true;

/** Same rule as `isInstanceAdmin`: a caller that selects columns needs `email` too. */
export function profileMayUseMeetings(
  profile: Pick<UserProfile, 'is_admin' | 'email'> | null
): boolean {
  if (!profile) return false;
  return !MEETINGS_ADMIN_ONLY || profile.is_admin === true || isAdminByEmail(profile.email);
}
