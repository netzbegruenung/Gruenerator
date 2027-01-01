/**
 * Wann ein Friend von sich aus schreibt. Eine eigene Datei ohne weitere
 * Importe: `friendRuntimes.ts` zieht die Compose-Module mit, die selbst wieder
 * auf den Thread zugreifen.
 *
 * `occasion`: schreibt nur bei Anlass, in einen Chat, den es schon gibt.
 * `daily`: ein Briefing je Tag — der Rahmen legt den Chat an, ersetzt die
 * unbeantwortete Nachricht und wartet einen laufenden Turn ab.
 */
import { type FriendId } from '@gruenerator/contracts';

export type FriendRhythm = 'occasion' | 'daily';

export const FRIEND_RHYTHM: Record<FriendId, FriendRhythm> = {
  social: 'occasion',
  assistenz: 'daily',
};

/**
 * Ob sich der Friend wirklich von selbst meldet. Ein Anlass-Friend schreibt nie
 * ohne Chat; „an“ wäre dann falsch, auch wenn die Vorgabe so steht.
 */
export function friendIsOn(friendId: FriendId, proactive: boolean, hasThread: boolean): boolean {
  return proactive && (FRIEND_RHYTHM[friendId] === 'daily' || hasThread);
}
