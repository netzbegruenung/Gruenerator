/**
 * Der Besuch: wer den Grünerator öffnet, bekommt das Briefing sofort, auch vor
 * der gewählten Uhrzeit — nur nicht vor dem frühesten Beginn des Friends, sonst
 * verbraucht jemand um halb eins das Briefing für den Morgen. Höchstens einmal
 * am Tag: die Zeile in `friend_runs` hält auch den Takt davon ab.
 */
import { FRIEND_RUN_HOURS, friendIdSchema, type FriendVisitStatus } from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { berlinDay, berlinHour, weekdayOf } from '../briefing/time.js';

import { accessibleFriends, type FriendUser } from './friendAccess.js';
import { getFriendPrefs } from './friendPrefs.js';
import { FRIEND_RUNTIMES } from './friendRuntimes.js';
import { runFriendProactive } from './proactiveRun.js';

export { type FriendVisitStatus };

const log = createLogger('friends:visit');

/** `too_early`: der Client soll den Tag nicht als gefragt abhaken. Wirft nie. */
export async function visitFriends(user: FriendUser, now = new Date()): Promise<FriendVisitStatus> {
  try {
    const daily = friendIdSchema.options.filter((id) => FRIEND_RUNTIMES[id].rhythm === 'daily');
    let status: FriendVisitStatus = 'none';
    for (const friendId of await accessibleFriends(user, daily)) {
      const prefs = await getFriendPrefs(user.id, friendId);
      if (!prefs.proactive || !prefs.weekdays.includes(weekdayOf(berlinDay(now)))) continue;
      if (berlinHour(now) < FRIEND_RUN_HOURS[friendId].first) {
        status = 'too_early';
        continue;
      }
      const result = await runFriendProactive(user.id, friendId, { now });
      // Auch reine Hinweise sind neue Nachrichten, die der Client nachladen soll.
      if (result && result !== 'deferred' && (result.outcome === 'posted' || result.hinted)) {
        return 'posted';
      }
    }
    return status;
  } catch (error) {
    log.warn(`visit failed user=${user.id}: ${(error as Error).message}`);
    return 'none';
  }
}
