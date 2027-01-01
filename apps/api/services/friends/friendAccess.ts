/**
 * Wer welchen Friend benutzen darf, an einer Stelle beantwortet: die Routen von
 * `/api/friends`, der Chat und der Takt der proaktiven Läufe lesen hier. Seit
 * 01/2027 sind Soli und Groala für alle offen; `'admins'` nimmt einen Friend
 * wieder auf die Instanz-Admins zurück. Clients zeichnen nur, was `GET /api/friends` nennt.
 */
import { type FriendId } from '@gruenerator/contracts';

import { isInstanceAdmin } from '../../utils/adminAuthz.js';

export const FRIEND_ACCESS: Record<FriendId, 'admins' | 'alle'> = {
  social: 'alle',
  assistenz: 'alle',
};

/** Ohne `email` entscheidet die Adresse aus dem Profil. */
export interface FriendUser {
  id: string;
  email?: string | null | undefined;
}

export async function canUseFriend(user: FriendUser, friendId: FriendId): Promise<boolean> {
  return FRIEND_ACCESS[friendId] === 'alle' || isInstanceAdmin(user.id, user.email);
}

/** Die erlaubten unter `among`, in deren Reihenfolge. */
export async function accessibleFriends(
  user: FriendUser,
  among: readonly FriendId[]
): Promise<FriendId[]> {
  const allowed = await Promise.all(among.map((id) => canUseFriend(user, id)));
  return among.filter((_, i) => allowed[i]);
}
