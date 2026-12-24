/** Je Friend das, was nur er kann: aus dem Kontext eines Laufs ein Ergebnis bauen. */
import { type FriendId } from '@gruenerator/contracts';

import { composeSocial } from './social/composeSocial.js';

import type { FriendCompose } from './friendRun.types.js';

export const FRIEND_RUNTIMES: Record<FriendId, { compose: FriendCompose }> = {
  // Erst beim Aufruf auflösen: `composeSocial` importiert den Rahmen zurück.
  social: { compose: (ctx) => composeSocial(ctx) },
};
