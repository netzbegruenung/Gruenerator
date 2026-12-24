/** Je Friend das, was nur er kann: aus dem Kontext eines Laufs ein Ergebnis bauen. */
import { type FriendId } from '@gruenerator/contracts';

import { composeSocial } from './social/composeSocial.js';

import type { FriendCompose } from './friendRun.types.js';

export const FRIEND_RUNTIMES: Record<FriendId, { compose: FriendCompose; scheduled: boolean }> = {
  social: { compose: composeSocial, scheduled: true },
  // Das Tagesbriefing fehlt noch: der Takt lässt Groala aus, ein Lauf von Hand schweigt.
  assistenz: {
    compose: async () => ({ outcome: 'silent', reason: 'Tagesbriefing noch nicht gebaut' }),
    scheduled: false,
  },
};
