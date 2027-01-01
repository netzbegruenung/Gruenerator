/**
 * Die Einstellungen eines Friends je Person (`friend_prefs`): was jeder Friend
 * hat, steht in Spalten, was nur er hat, als geprüftes JSON in `own`. Fehlt die
 * Zeile, gelten `FRIEND_PREF_DEFAULTS`; bei Groala folgt „Meldet sich von selbst"
 * dann dem alten Schalter fürs Tagesbriefing (`profiles.proactive_briefing_enabled`).
 *
 * „Meldet sich von selbst" abschalten kann die Person (`user`) oder die
 * Fehlerbremse nach wiederholten Fehlschlägen (`failures`); einschalten nur die
 * Person.
 */
import {
  friendOwnSettingsSchemas,
  type FriendId,
  type FriendPausedReason,
  type FriendPrefs,
  type FriendPrefsOf,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

import type { FriendPrefsRow } from '../../database/schema/friends.js';

export { type FriendPrefs };

const log = createLogger('friends:prefs');

const SHARED_DEFAULTS: FriendPrefs = {
  proactive: true,
  pausedReason: null,
  push: true,
  weekdays: [1, 2, 3, 4, 5],
  email: false,
  runHour: null,
  tone: 'locker',
  readBoards: false,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
};

export const FRIEND_PREF_DEFAULTS: { [F in FriendId]: FriendPrefsOf<F> } = {
  social: {
    ...SHARED_DEFAULTS,
    sharepic: false,
    anniversaries: true,
    landesverband: null,
    platforms: ['instagram', 'facebook'],
    postsFor: null,
    account: null,
  },
  assistenz: {
    ...SHARED_DEFAULTS,
    // Ohne Zeile gilt der Schalter im Profil.
    proactive: false,
    readBoards: true,
    lagebild: true,
    partyNews: true,
    recap: true,
    hints: true,
  },
};

/** Wessen „Meldet sich von selbst" ohne Zeile dem Briefing-Schalter im Profil folgt. */
const followsBriefingSwitch = (friendId: FriendId): boolean => friendId === 'assistenz';
const BRIEFING_SWITCH = `SELECT proactive_briefing_enabled FROM profiles WHERE id = $1`;

const COLUMNS = {
  proactive: 'proactive',
  pausedReason: 'paused_reason',
  push: 'push',
  weekdays: 'weekdays',
  email: 'email',
  runHour: 'run_hour',
  tone: 'tone',
  readBoards: 'read_boards',
  cloudFolders: 'cloud_folders',
  readCalendar: 'read_calendar',
  connectorId: 'connector_id',
} as const satisfies Record<keyof FriendPrefs, keyof FriendPrefsRow>;

const SELECTED = [...Object.values(COLUMNS), 'own'].join(', ');

type PrefsRow = Pick<FriendPrefsRow, (typeof COLUMNS)[keyof typeof COLUMNS] | 'own'>;

function fromRow<F extends FriendId>(friendId: F, r: PrefsRow): FriendPrefsOf<F> {
  const own = friendOwnSettingsSchemas[friendId].partial().safeParse(r.own);
  // Ohne Inhalte: in `own` stehen Accounts und Ortsverbände der Person.
  if (!own.success) log.warn(`own settings unreadable, using defaults friend=${friendId}`);
  return {
    ...FRIEND_PREF_DEFAULTS[friendId],
    proactive: r.proactive,
    pausedReason: r.proactive ? null : r.paused_reason,
    push: r.push,
    weekdays: r.weekdays,
    email: r.email,
    runHour: r.run_hour,
    tone: r.tone,
    readBoards: r.read_boards,
    cloudFolders: r.cloud_folders,
    readCalendar: r.read_calendar,
    connectorId: r.connector_id,
    ...own.data,
  };
}

export async function getFriendPrefs<F extends FriendId>(
  userId: string,
  friendId: F
): Promise<FriendPrefsOf<F>> {
  const rows = (await getPostgresInstance().query(
    `SELECT ${SELECTED} FROM friend_prefs WHERE user_id = $1 AND friend_id = $2`,
    [userId, friendId]
  )) as PrefsRow[];
  if (rows[0]) return fromRow(friendId, rows[0]);
  if (!followsBriefingSwitch(friendId)) return FRIEND_PREF_DEFAULTS[friendId];
  const profile = (await getPostgresInstance().query(BRIEFING_SWITCH, [userId])) as Array<{
    proactive_briefing_enabled: boolean | null;
  }>;
  return {
    ...FRIEND_PREF_DEFAULTS[friendId],
    proactive: profile[0]?.proactive_briefing_enabled === true,
  };
}

/** Ein leerer Text heißt „nicht gesetzt" — dann gilt wieder der Vorschlag aus den Rollen. */
function blankToNull(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() || null : value;
}

/**
 * Ändert nur, was `patch` nennt, in einem Statement: gleichzeitige Änderungen
 * verschiedener Felder überschreiben sich nicht. `pausedReason` folgt aus
 * `proactive` und `reason`. Das Projekt steht am Thread, nicht hier
 * (`friendProject.ts`).
 */
export async function updateFriendPrefs<F extends FriendId>(
  userId: string,
  friendId: F,
  patch: Partial<FriendPrefsOf<F>>,
  reason: FriendPausedReason = 'user'
): Promise<FriendPrefsOf<F>> {
  const given: Record<string, unknown> = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined)
  );
  delete given.pausedReason;
  if (patch.proactive !== undefined) given.pausedReason = patch.proactive ? null : reason;

  const ownKeys = Object.keys(friendOwnSettingsSchemas[friendId].shape);
  const own = Object.fromEntries(
    ownKeys.filter((key) => key in given).map((key) => [key, blankToNull(given[key])])
  );
  const defaults: Record<string, unknown> = FRIEND_PREF_DEFAULTS[friendId];
  const newOwn = { ...Object.fromEntries(ownKeys.map((key) => [key, defaults[key]])), ...own };

  const keys = Object.keys(COLUMNS) as Array<keyof typeof COLUMNS>;
  // Eine neue Zeile bekommt die Vorgaben des Friends, nicht die der Spalten.
  const fromProfile = followsBriefingSwitch(friendId);
  const inserted = keys.map((key) => {
    if (key === 'proactive' && fromProfile && !(key in given)) return null;
    const value = key in given ? given[key] : defaults[key];
    return key === 'cloudFolders' ? JSON.stringify(value) : value;
  });
  const changed = keys.filter((key) => key in given).map((key) => COLUMNS[key]);
  const columns = ['user_id', 'friend_id', ...Object.values(COLUMNS), 'own'];
  const values = [userId, friendId, ...inserted, JSON.stringify(newOwn)];
  const placeholders = values.map((_, i) =>
    fromProfile && columns[i] === 'proactive'
      ? `COALESCE($${i + 1}::boolean, (${BRIEFING_SWITCH}), FALSE)`
      : `$${i + 1}`
  );
  const rows = (await getPostgresInstance().query(
    `INSERT INTO friend_prefs (${columns.join(', ')}, updated_at)
     VALUES (${placeholders.join(', ')}, NOW())
     ON CONFLICT (user_id, friend_id) DO UPDATE SET
       ${changed.map((column) => `${column} = EXCLUDED.${column}, `).join('')}
       own = friend_prefs.own || $${values.length + 1}::jsonb,
       updated_at = NOW()
     RETURNING ${SELECTED}`,
    [...values, JSON.stringify(own)]
  )) as PrefsRow[];
  return fromRow(friendId, rows[0]!);
}

export async function setFriendProactive<F extends FriendId>(
  userId: string,
  friendId: F,
  proactive: boolean,
  reason: FriendPausedReason = 'user'
): Promise<FriendPrefsOf<F>> {
  // TypeScript prüft ein Teilobjekt nicht gegen den generischen Schnitt.
  const patch = { proactive } as Partial<FriendPrefsOf<F>>;
  return updateFriendPrefs(userId, friendId, patch, reason);
}
