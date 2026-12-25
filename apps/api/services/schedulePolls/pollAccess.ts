/**
 * The one answer to who may do what with a poll. The link is the key: a project
 * share only shows it to the members, who always have an account. Only the owner
 * manages; guests need a poll that is open to them.
 */
import { type SchedulePoll, type SchedulePollLinkAccess } from '@gruenerator/contracts';

export type PollAccess = SchedulePoll['viewer'] | 'login_required' | 'not_found';

export function pollAccess(
  poll: { user_id: string; link_access: SchedulePollLinkAccess } | null,
  userId: string | null
): PollAccess {
  if (!poll) return 'not_found';
  if (userId !== null) return poll.user_id === userId ? 'owner' : 'account';
  return poll.link_access === 'public' ? 'guest' : 'login_required';
}
