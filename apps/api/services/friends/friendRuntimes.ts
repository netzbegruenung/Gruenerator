/** Je Friend das, was nur er kann: aus dem Kontext eines Laufs ein Ergebnis bauen. */
import { type FriendId } from '@gruenerator/contracts';

import { composeAssistenz } from './assistenz/composeAssistenz.js';
import { composeSocial } from './social/composeSocial.js';

import type { FriendCompose } from './friendRun.types.js';

interface FriendRuntime {
  compose: FriendCompose;
  /**
   * `occasion`: schreibt nur bei Anlass, in einen Chat, den die Person geöffnet
   * hat. `daily`: ein Briefing je Tag — der Rahmen legt den Chat an, ersetzt die
   * unbeantwortete Nachricht und wartet einen laufenden Turn ab.
   */
  rhythm: 'occasion' | 'daily';
}

export const FRIEND_RUNTIMES: Record<FriendId, FriendRuntime> = {
  social: { compose: composeSocial, rhythm: 'occasion' },
  assistenz: { compose: composeAssistenz, rhythm: 'daily' },
};
