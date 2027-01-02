/**
 * Was nur die Hinweise lesen: der Ledger `friend_hints`, liegengebliebene
 * Erwähnungen in Projekten und die eigenen offenen Terminumfragen. Was die
 * Person ausgeschaltet hat, ruft der Aufrufer gar nicht erst auf.
 */
import {
  type FriendFeedback,
  type FriendHintKind,
  type SchedulePollListItem,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { berlinDay } from '../../briefing/time.js';
import { listPollsFor } from '../../schedulePolls/pollRepository.js';

import type { DealtHints, Mention } from './finds.js';

/** Jünger braucht es keinen Hinweis, älter ist es keiner mehr wert. */
const MENTION_MIN_DAYS = 2;
const MENTION_MAX_DAYS = 14;
const MENTION_LIMIT = 5;
const EXCERPT_MAX = 300;
/** Titel von `notifyGroupActivity`: „<Name> hat dich erwähnt“. */
const MENTION_TITLE = / hat dich erwähnt$/;

export interface RecentHint {
  kind: FriendHintKind;
  day: string;
  feedback: FriendFeedback | null;
}

export async function loadDealtHints(userId: string, day: string): Promise<DealtHints> {
  const rows = (await getPostgresInstance().query(
    `SELECT key, max(day)::text AS day,
            (max(day) FILTER (WHERE kind = 'karte_liegt' AND outcome = 'posted'))::text AS card_day
       FROM friend_hints
      WHERE user_id = $1 AND friend_id = 'assistenz' AND day <= $2::date
      GROUP BY key`,
    [userId, day]
  )) as Array<{ key: string; day: string; card_day: string | null }>;
  const cardDays = rows.flatMap((r) => r.card_day ?? []).sort();
  return {
    byKey: new Map(rows.map((r) => [r.key, r.day])),
    lastCardHintDay: cardDays[cardDays.length - 1] ?? null,
  };
}

/**
 * Ungelesene Erwähnungen aus lebenden Projekten, in denen die Person noch
 * Mitglied ist. Der Auszug ist der Text der Benachrichtigung, schon gekürzt und
 * mit dem Namen davor.
 */
export async function loadMentions(userId: string, now: Date): Promise<Mention[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT n.id::text AS id, n.title, n.body, n.action_url, n.created_at, g.name AS project
       FROM notifications n
       JOIN groups g ON g.id::text = n.metadata->>'groupId'
        AND g.deleted_at IS NULL AND g.archived_at IS NULL
       JOIN group_memberships gm ON gm.group_id = g.id AND gm.user_id = n.user_id
        AND gm.is_active = TRUE
      WHERE n.user_id = $1 AND n.type = 'group_user_mentioned' AND n.is_read IS NOT TRUE
        AND n.action_url IS NOT NULL
        AND n.created_at <= $2::timestamptz - make_interval(days => $3)
        AND n.created_at >= $2::timestamptz - make_interval(days => $4)
      ORDER BY n.created_at DESC
      LIMIT $5`,
    [userId, now.toISOString(), MENTION_MIN_DAYS, MENTION_MAX_DAYS, MENTION_LIMIT]
  )) as Array<{
    id: string;
    title: string;
    body: string | null;
    action_url: string;
    created_at: Date | string;
    project: string;
  }>;
  return rows.map((row) => {
    const author = row.title.replace(MENTION_TITLE, '');
    const body = row.body ?? '';
    const prefix = `${author}: `;
    const text = (body.startsWith(prefix) ? body.slice(prefix.length) : body).trim();
    return {
      notificationId: row.id,
      author,
      project: row.project,
      createdDay: berlinDay(new Date(row.created_at)),
      excerpt: text.slice(0, EXCERPT_MAX) || null,
      url: row.action_url,
    };
  });
}

/** Die eigenen Terminumfragen, auf die man noch antworten kann. */
export async function loadOpenOwnPolls(
  userId: string,
  today: string
): Promise<SchedulePollListItem[]> {
  const polls = await listPollsFor(userId, today);
  return polls.filter((p) => p.isOwner && p.status === 'open');
}

/** Die letzten geschriebenen Hinweise samt Bewertung, jüngste zuerst. */
export async function loadRecentHints(userId: string, limit: number): Promise<RecentHint[]> {
  return (await getPostgresInstance().query(
    `SELECT kind, day::text AS day, feedback FROM friend_hints
      WHERE user_id = $1 AND friend_id = 'assistenz' AND outcome = 'posted'
      ORDER BY friend_hints.day DESC, created_at DESC
      LIMIT $2`,
    [userId, limit]
  )) as RecentHint[];
}
