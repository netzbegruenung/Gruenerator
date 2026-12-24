/**
 * Die Einstellungen eines Friends je Person (`friend_prefs`): ob er sich von
 * selbst meldet, ob die Nachricht auch per Mail kommt und ein Sharepic
 * beiliegt, ab wann am Tag, was er liest und wie er schreibt. Fehlt die Zeile,
 * gelten `FRIEND_PREF_DEFAULTS` — dieselben Vorgaben wie in der Migration.
 *
 * „Meldet sich von selbst" abschalten kann die Person (`user`) oder die
 * Fehlerbremse nach wiederholten Fehlschlägen (`failures`); einschalten nur die
 * Person.
 */
import {
  type FriendCloudFolder,
  type FriendId,
  type FriendLandesverband,
  type FriendPausedReason,
  type FriendPlatform,
  type FriendPrefs,
  type FriendSettingsBody,
  type FriendTone,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

export { type FriendPrefs };

export const FRIEND_PREF_DEFAULTS: FriendPrefs = {
  proactive: true,
  pausedReason: null,
  email: false,
  sharepic: false,
  runHour: null,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram', 'facebook'],
  tone: 'locker',
  postsFor: null,
  account: null,
  readBoards: false,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
};

interface PrefsRow {
  friend_id: FriendId;
  proactive: boolean;
  paused_reason: FriendPausedReason | null;
  email: boolean;
  sharepic: boolean;
  run_hour: number | null;
  anniversaries: boolean;
  landesverband: FriendLandesverband | null;
  platforms: FriendPlatform[];
  tone: FriendTone;
  posts_for: string | null;
  account: string | null;
  read_boards: boolean;
  cloud_folders: FriendCloudFolder[];
  read_calendar: boolean;
  connector_id: string | null;
}

function fromRow(r: PrefsRow): FriendPrefs {
  return {
    proactive: r.proactive,
    pausedReason: r.proactive ? null : r.paused_reason,
    email: r.email,
    sharepic: r.sharepic,
    runHour: r.run_hour,
    anniversaries: r.anniversaries,
    landesverband: r.landesverband,
    platforms: r.platforms.length > 0 ? r.platforms : FRIEND_PREF_DEFAULTS.platforms,
    tone: r.tone,
    postsFor: r.posts_for,
    account: r.account,
    readBoards: r.read_boards,
    cloudFolders: r.cloud_folders,
    readCalendar: r.read_calendar,
    connectorId: r.connector_id,
  };
}

export async function getFriendPrefs(
  userId: string,
  friendIds: readonly FriendId[]
): Promise<Map<FriendId, FriendPrefs>> {
  const rows = (await getPostgresInstance().query(
    `SELECT friend_id, proactive, paused_reason, email, sharepic, run_hour, anniversaries,
            landesverband, platforms, tone, posts_for, account,
            read_boards, cloud_folders, read_calendar, connector_id
     FROM friend_prefs WHERE user_id = $1 AND friend_id = ANY($2::text[])`,
    [userId, friendIds]
  )) as PrefsRow[];
  const byId = new Map(friendIds.map((id) => [id, FRIEND_PREF_DEFAULTS]));
  for (const r of rows) byId.set(r.friend_id, fromRow(r));
  return byId;
}

/** Ein leerer Text heißt „nicht gesetzt" — dann gilt wieder der Vorschlag aus den Rollen. */
function blankToNull(value: string | null | undefined): string | null | undefined {
  return value === undefined ? undefined : value?.trim() || null;
}

/** Ändert nur, was `patch` nennt. Das Projekt steht am Thread, nicht hier (`friendProject.ts`). */
export async function updateFriendPrefs(
  userId: string,
  friendId: FriendId,
  patch: Omit<FriendSettingsBody, 'projectId'>,
  reason: FriendPausedReason = 'user'
): Promise<FriendPrefs> {
  const current = (await getFriendPrefs(userId, [friendId])).get(friendId)!;
  const postsFor = blankToNull(patch.postsFor);
  const account = blankToNull(patch.account);
  // Die Teilmenge ohne die nicht genannten Felder — ein `undefined` überschriebe sonst den Stand.
  const given = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined)
  ) as Partial<FriendPrefs>;
  const next: FriendPrefs = {
    ...current,
    ...given,
    ...(postsFor !== undefined && { postsFor }),
    ...(account !== undefined && { account }),
  };
  if (patch.proactive !== undefined) next.pausedReason = patch.proactive ? null : reason;
  await getPostgresInstance().query(
    `INSERT INTO friend_prefs (user_id, friend_id, proactive, paused_reason, email, sharepic,
       run_hour, anniversaries, landesverband, platforms, tone, posts_for, account,
       read_boards, cloud_folders, read_calendar, connector_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::text[], $11, $12, $13,
       $14, $15::jsonb, $16, $17, NOW())
     ON CONFLICT (user_id, friend_id) DO UPDATE SET
       proactive = EXCLUDED.proactive, paused_reason = EXCLUDED.paused_reason,
       email = EXCLUDED.email, sharepic = EXCLUDED.sharepic, run_hour = EXCLUDED.run_hour,
       anniversaries = EXCLUDED.anniversaries, landesverband = EXCLUDED.landesverband,
       platforms = EXCLUDED.platforms, tone = EXCLUDED.tone, posts_for = EXCLUDED.posts_for,
       account = EXCLUDED.account, read_boards = EXCLUDED.read_boards,
       cloud_folders = EXCLUDED.cloud_folders, read_calendar = EXCLUDED.read_calendar,
       connector_id = EXCLUDED.connector_id, updated_at = NOW()`,
    [
      userId,
      friendId,
      next.proactive,
      next.pausedReason,
      next.email,
      next.sharepic,
      next.runHour,
      next.anniversaries,
      next.landesverband,
      next.platforms,
      next.tone,
      next.postsFor,
      next.account,
      next.readBoards,
      JSON.stringify(next.cloudFolders),
      next.readCalendar,
      next.connectorId,
    ]
  );
  return next;
}

export async function setFriendProactive(
  userId: string,
  friendId: FriendId,
  proactive: boolean,
  reason: FriendPausedReason = 'user'
): Promise<FriendPrefs> {
  return updateFriendPrefs(userId, friendId, { proactive }, reason);
}
