import { CURRENT_PRODUCT } from '../../config/product.js';
import { isAdminByEmail } from '../../utils/adminEmails.js';
import { type UserProfile } from '../user/types.js';

/**
 * Gate: creating and managing Terminumfragen is for instance admins for now, on
 * the web, in the chat and over MCP. Opening and answering a poll never asks
 * here: everybody who was invited may answer. To open the feature up, set this
 * to false and drop the `terminumfragen` row in the web's adminToolsGate.tsx.
 *
 * A product with a list of its own opens the feature by naming the path there.
 */
export const SCHEDULE_POLLS_ADMIN_ONLY = CURRENT_PRODUCT.apiPrefixes === null;

export function profileMayUseSchedulePolls(
  profile: Pick<UserProfile, 'is_admin' | 'email'> | null
): boolean {
  if (!profile) return false;
  return !SCHEDULE_POLLS_ADMIN_ONLY || profile.is_admin === true || isAdminByEmail(profile.email);
}
