import { type UserProfile } from '../user/types.js';

/**
 * Gate: meetings and the calendar are for instance admins for now. To open the
 * feature up, set this to false and drop the `meetings` row in the web's
 * adminToolsGate.tsx.
 */
export const MEETINGS_ADMIN_ONLY = true;

export function profileMayUseMeetings(profile: Pick<UserProfile, 'is_admin'> | null): boolean {
  return profile !== null && (!MEETINGS_ADMIN_ONLY || profile.is_admin === true);
}
