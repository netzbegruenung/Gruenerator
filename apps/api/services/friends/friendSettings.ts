/**
 * Die eine Speicherfunktion für die Einstellungen eines Friends, für die Route
 * und den Chat: Zugang, Felder, Uhrzeit, Konnektor und Projekt, dann
 * `updateFriendPrefs`.
 */
import {
  FRIEND_RUN_HOURS,
  friendSettableSchemas,
  type FriendId,
  type FriendPrefsOf,
  type FriendSettingsBody,
} from '@gruenerator/contracts';

import { canUseFriend, type FriendUser } from './friendAccess.js';
import { updateFriendPrefs } from './friendPrefs.js';
import { setFriendProject } from './friendProject.js';
import { FRIEND_RHYTHM } from './friendRhythm.js';
import { ownsConnector } from './friendSources.js';
import { ensureFriendThread } from './friendThread.js';

const PROJECT_REFUSED = {
  not_member: 'Du bist in diesem Projekt nicht (mehr) Mitglied.',
  archived: 'Dieses Projekt ist archiviert.',
} as const;

export type SaveFriendSettingsResult =
  { ok: true } | { ok: false; status: 400 | 404; message: string };

const refused = (message: string): SaveFriendSettingsResult => ({
  ok: false,
  status: 400,
  message,
});

export async function saveFriendSettings(
  user: FriendUser,
  friendId: FriendId,
  body: FriendSettingsBody
): Promise<SaveFriendSettingsResult> {
  if (!(await canUseFriend(user, friendId))) {
    return { ok: false, status: 404, message: 'Nicht gefunden.' };
  }
  // Auch ohne die Route davor (Chat): Unbekanntes und Ungültiges wird nicht gespeichert.
  const parsed = friendSettableSchemas[friendId].safeParse(body);
  if (!parsed.success) {
    return refused(
      parsed.error.issues.some((issue) => issue.code === 'unrecognized_keys')
        ? 'Diese Einstellung gibt es bei diesem Friend nicht.'
        : 'Dieser Wert ist für die Einstellung nicht möglich.'
    );
  }
  const { projectId, ...patch }: FriendSettingsBody = parsed.data;
  const { first, last } = FRIEND_RUN_HOURS[friendId];
  if (typeof patch.runHour === 'number' && (patch.runHour < first || patch.runHour > last)) {
    return refused(`Die Uhrzeit muss zwischen ${first} und ${last} Uhr liegen.`);
  }
  if (patch.connectorId && !(await ownsConnector(user.id, patch.connectorId))) {
    return refused('Diesen Konnektor hast du nicht (mehr) verbunden.');
  }
  if (projectId !== undefined) {
    const linked = await setFriendProject(user.id, friendId, projectId);
    if (linked !== 'ok') return refused(PROJECT_REFUSED[linked]);
  }
  // Das Zod-Teilobjekt erlaubt `undefined`, `Partial` nicht; `updateFriendPrefs` lässt solche Felder aus.
  await updateFriendPrefs(user.id, friendId, patch as Partial<FriendPrefsOf<FriendId>>);
  // Ein Anlass-Friend schreibt nur in einen Chat, den es gibt: ohne ihn bliebe
  // das Einschalten folgenlos. Ein Briefing-Friend legt ihn beim Lauf selbst an.
  if (patch.proactive === true && FRIEND_RHYTHM[friendId] === 'occasion') {
    await ensureFriendThread(user.id, friendId);
  }
  return { ok: true };
}
