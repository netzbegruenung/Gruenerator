/** Je Friend das, was nur er kann: aus dem Kontext eines Laufs ein Ergebnis bauen. */
import { type FriendId } from '@gruenerator/contracts';

import { composeAssistenz } from './assistenz/composeAssistenz.js';
import { FRIEND_RHYTHM, type FriendRhythm } from './friendRhythm.js';
import { composeSocial } from './social/composeSocial.js';

import type { FriendCompose } from './friendRun.types.js';

interface FriendRuntime {
  compose: FriendCompose;
  rhythm: FriendRhythm;
}

export const FRIEND_RUNTIMES: Record<FriendId, FriendRuntime> = {
  social: { compose: composeSocial, rhythm: FRIEND_RHYTHM.social },
  assistenz: { compose: composeAssistenz, rhythm: FRIEND_RHYTHM.assistenz },
};
