/** Je Friend das, was nur er kann: aus dem Kontext eines Laufs ein Ergebnis bauen. */
import { type FriendId } from '@gruenerator/contracts';

import { composeAssistenz } from './assistenz/composeAssistenz.js';
import { composeSocial } from './social/composeSocial.js';

import type { FriendCompose } from './friendRun.types.js';

export const FRIEND_RUNTIMES: Record<FriendId, { compose: FriendCompose; scheduled: boolean }> = {
  social: { compose: composeSocial, scheduled: true },
  // Der Takt lässt Groala noch aus; ein Lauf von Hand schreibt das Briefing schon.
  assistenz: { compose: composeAssistenz, scheduled: false },
};
