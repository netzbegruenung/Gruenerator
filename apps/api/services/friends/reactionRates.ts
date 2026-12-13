/**
 * Reaktionsquoten auf Friend-Vorschläge: was andere mit einem Vorschlag der
 * gleichen Art und des gleichen Themas gemacht haben. Zugestellt heißt
 * `outcome = 'posted'`; Signale stehen in `friend_signals`.
 *
 * Die Stufe eines Vorschlags (höchste erreichte zählt) ist HIER festgelegt und
 * nirgends sonst: `SIGNAL_STAGE` für Code, `stageSql` für SQL (eigene Historie,
 * Quoten, Admin-Galerie).
 */
import {
  type FriendId,
  type FriendSignalKind,
  type FriendSuggestionKind,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

export const REACTION_WINDOW_DAYS = 60;
/** Eine Aggregatzeile braucht mindestens so viele verschiedene Personen … */
export const MIN_PEOPLE = 5;
/** … und eine Landesverbandszeile zusätzlich so viele Vorschläge. */
export const MIN_LV_SUGGESTIONS = 20;

export type SuggestionStage = 0 | 1 | 2 | 3;

/** 1 eingegangen, 2 genutzt, 3 gepostet; 0 (kein Signal) steht nicht in der Tabelle. */
export const SIGNAL_STAGE: Record<FriendSignalKind, 1 | 2 | 3> = {
  replied: 1,
  edited_sharepic: 1,
  copied_text: 2,
  opened_editor: 2,
  downloaded: 2,
  posted_detected: 3,
};

/**
 * SQL-Ausdruck: höchste Stufe (0–3) der Signale des Laufs `runAlias`
 * (Alias einer `friend_runs`-Zeile). Korreliert, daher in jedem SELECT nutzbar.
 */
export function stageSql(runAlias: string): string {
  const branches = Object.entries(SIGNAL_STAGE)
    .map(([kind, stage]) => `WHEN '${kind}' THEN ${stage}`)
    .join(' ');
  return `(SELECT COALESCE(MAX(CASE s.kind ${branches} ELSE 0 END), 0)::int
     FROM friend_signals s
     WHERE s.user_id = ${runAlias}.user_id AND s.friend_id = ${runAlias}.friend_id
       AND s.day = ${runAlias}.day)`;
}

export interface ReactionRate {
  kind: FriendSuggestionKind;
  topic: string | null;
  suggestions: number;
  people: number;
  reacted: number;
  rejected: number;
  posted: number;
}

export interface ReactionRateQuery {
  friendId: FriendId;
  locale: 'de-DE' | 'de-AT';
  /** Gesetzt: nur Vorschläge dieses Landesverbands, mit höherer Mindestgröße. */
  landesverband: string | null;
  since: string;
  until: string;
}

export async function loadReactionRates(q: ReactionRateQuery): Promise<ReactionRate[]> {
  const lv = q.landesverband !== null;
  const rows = (await getPostgresInstance().query(
    `SELECT kind, topic,
            COUNT(*)::int AS suggestions,
            COUNT(DISTINCT user_id)::int AS people,
            COUNT(*) FILTER (WHERE stage >= 1 OR feedback = 'positive')::int AS reacted,
            COUNT(*) FILTER (WHERE feedback = 'negative')::int AS rejected,
            COUNT(*) FILTER (WHERE stage = 3)::int AS posted
     FROM (
       SELECT r.user_id, r.kind, r.topic, r.feedback, ${stageSql('r')} AS stage
       FROM friend_runs r
       WHERE r.friend_id = $1 AND r.outcome = 'posted' AND r.kind IS NOT NULL
         AND r.locale = $2 AND r.day >= $3::date AND r.day <= $4::date
         AND ($5::text IS NULL OR r.landesverband = $5)
     ) x
     GROUP BY kind, topic
     HAVING COUNT(DISTINCT user_id) >= ${MIN_PEOPLE}
       AND (NOT $6::boolean OR COUNT(*) >= ${MIN_LV_SUGGESTIONS})
     ORDER BY kind, topic`,
    [q.friendId, q.locale, q.since, q.until, q.landesverband, lv]
  )) as ReactionRate[];
  return rows;
}
