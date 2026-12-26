/**
 * SQL of the Terminumfragen. Every write locks the poll row first
 * (`lockPoll`), so limits, status and removing an option hold against an
 * answer that arrives at the same moment.
 */
import {
  type SchedulePollListItem,
  type SchedulePollSlot,
  type SchedulePollVotes,
} from '@gruenerator/contracts';

import { type SchedulePollRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { removeAllGroupShares } from '../groups/groupShareWriter.js';
import { activeProjectsSql } from '../meetings/meetingAccess.js';
import { deleteNotificationGroups } from '../notifications/NotificationService.js';
import { deleteTrashedRow, isRowId, type OwnedTrashTable } from '../trash/ownedRowTrash.js';

import { type PollData, pollStatus } from './pollResults.js';

import type { PoolClient } from 'pg';

const DAY = 'YYYY-MM-DD';
const CLOCK = 'HH24:MI';
const NO_NAME = 'Ohne Namen';

export type LockedPoll = Pick<SchedulePollRow, 'id' | 'user_id' | 'title' | 'share_token'> & {
  link_access: SchedulePollRow['link_access'];
  closes_on: string | null;
  is_decided: boolean;
};

export const inPollTransaction = <T>(run: (tx: PoolClient) => Promise<T>): Promise<T> =>
  getPostgresInstance().transaction(run);

export async function lockPoll(
  tx: PoolClient,
  by: { id: string } | { token: string }
): Promise<LockedPoll | null> {
  const [column, value] = 'id' in by ? ['id', by.id] : ['share_token', by.token];
  if (column === 'id' && !isRowId(value)) return null;
  const { rows } = await tx.query<Omit<LockedPoll, 'is_decided'>>(
    `SELECT id, user_id, title, share_token, link_access, to_char(closes_on, '${DAY}') AS closes_on
       FROM schedule_polls
      WHERE ${column} = $1 AND deleted_at IS NULL
      FOR UPDATE`,
    [value]
  );
  const [poll] = rows;
  if (!poll) return null;
  // A statement of its own: a subquery above would read the snapshot from before the wait.
  const decided = await tx.query(
    'SELECT 1 FROM schedule_poll_options WHERE poll_id = $1 AND chosen_at IS NOT NULL',
    [poll.id]
  );
  return { ...poll, is_decided: decided.rows.length > 0 };
}

export async function insertPoll(
  tx: PoolClient,
  poll: Pick<
    SchedulePollRow,
    'user_id' | 'share_token' | 'title' | 'description' | 'location' | 'link_access' | 'closes_on'
  >
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO schedule_polls
       (user_id, share_token, title, description, location, link_access, closes_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      poll.user_id,
      poll.share_token,
      poll.title,
      poll.description,
      poll.location,
      poll.link_access,
      poll.closes_on,
    ]
  );
  return rows[0].id;
}

/** A field that is not in `changes` keeps its value; `null` clears it. */
export async function updatePollFields(
  tx: PoolClient,
  id: string,
  changes: Partial<
    Pick<SchedulePollRow, 'title' | 'description' | 'location' | 'link_access' | 'closes_on'>
  >
): Promise<void> {
  await tx.query(
    `UPDATE schedule_polls p
        SET title = COALESCE(c.title, p.title),
            link_access = COALESCE(c.link_access, p.link_access),
            description = CASE WHEN $2::jsonb ? 'description' THEN c.description ELSE p.description END,
            location = CASE WHEN $2::jsonb ? 'location' THEN c.location ELSE p.location END,
            closes_on = CASE WHEN $2::jsonb ? 'closes_on' THEN c.closes_on ELSE p.closes_on END,
            updated_at = now()
       FROM jsonb_to_record($2::jsonb)
         AS c(title TEXT, link_access TEXT, description TEXT, location TEXT, closes_on DATE)
      WHERE p.id = $1 AND p.deleted_at IS NULL`,
    [id, JSON.stringify(changes)]
  );
}

/** A slot the poll already has is skipped. */
export async function addOptions(
  tx: PoolClient,
  pollId: string,
  slots: readonly SchedulePollSlot[]
): Promise<void> {
  await tx.query(
    `INSERT INTO schedule_poll_options (poll_id, day, start_time, end_time)
     SELECT $1, s.day, s."startTime", s."endTime"
       FROM jsonb_to_recordset($2::jsonb) AS s(day DATE, "startTime" TIME, "endTime" TIME)
     ON CONFLICT DO NOTHING`,
    [pollId, JSON.stringify(slots)]
  );
}

export async function removeOptions(tx: PoolClient, pollId: string, ids: string[]): Promise<void> {
  await tx.query('DELETE FROM schedule_poll_options WHERE poll_id = $1 AND id = ANY($2::uuid[])', [
    pollId,
    ids,
  ]);
}

export async function optionIds(
  tx: PoolClient,
  pollId: string
): Promise<Map<string, { hasVotes: boolean; isChosen: boolean }>> {
  const { rows } = await tx.query<{ id: string; has_votes: boolean; is_chosen: boolean }>(
    `SELECT o.id, o.chosen_at IS NOT NULL AS is_chosen,
            EXISTS (SELECT 1 FROM schedule_poll_votes v WHERE v.option_id = o.id) AS has_votes
       FROM schedule_poll_options o WHERE o.poll_id = $1`,
    [pollId]
  );
  return new Map(rows.map((row) => [row.id, { hasVotes: row.has_votes, isChosen: row.is_chosen }]));
}

export async function setChosen(
  tx: PoolClient,
  pollId: string,
  optionId: string | null
): Promise<void> {
  await tx.query(
    'UPDATE schedule_poll_options SET chosen_at = NULL WHERE poll_id = $1 AND chosen_at IS NOT NULL',
    [pollId]
  );
  if (optionId) {
    await tx.query(
      'UPDATE schedule_poll_options SET chosen_at = now() WHERE poll_id = $1 AND id = $2',
      [pollId, optionId]
    );
  }
}

/** Whose answer: a person with an account, or a guest by the hash of their secret. */
export type Answerer = { userId: string } | { guestSecretHash: string };

function answererSql(answerer: Answerer): [string, string] {
  return 'userId' in answerer
    ? ['user_id', answerer.userId]
    : ['guest_secret_hash', answerer.guestSecretHash];
}

export async function findAnswerId(
  tx: PoolClient,
  pollId: string,
  answerer: Answerer
): Promise<string | null> {
  const [column, value] = answererSql(answerer);
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM schedule_poll_answers WHERE poll_id = $1 AND ${column} = $2`,
    [pollId, value]
  );
  return rows[0]?.id ?? null;
}

export async function countAnswers(tx: PoolClient, pollId: string): Promise<number> {
  const { rows } = await tx.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM schedule_poll_answers WHERE poll_id = $1',
    [pollId]
  );
  return rows[0].count;
}

export async function insertAnswer(
  tx: PoolClient,
  pollId: string,
  answerer: Answerer,
  guestName: string | null
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO schedule_poll_answers (poll_id, user_id, guest_secret_hash, guest_name)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [
      pollId,
      'userId' in answerer ? answerer.userId : null,
      'userId' in answerer ? null : answerer.guestSecretHash,
      guestName,
    ]
  );
  return rows[0].id;
}

export async function renameGuest(tx: PoolClient, answerId: string, name: string): Promise<void> {
  await tx.query('UPDATE schedule_poll_answers SET guest_name = $2 WHERE id = $1', [
    answerId,
    name,
  ]);
}

export async function replaceVotes(
  tx: PoolClient,
  answerId: string,
  votes: SchedulePollVotes
): Promise<void> {
  await tx.query('DELETE FROM schedule_poll_votes WHERE answer_id = $1', [answerId]);
  await tx.query(
    `INSERT INTO schedule_poll_votes (answer_id, option_id, vote)
     SELECT $1, v.key::uuid, v.value FROM jsonb_each_text($2::jsonb) v`,
    [answerId, JSON.stringify(votes)]
  );
  await tx.query('UPDATE schedule_poll_answers SET updated_at = now() WHERE id = $1', [answerId]);
}

export async function deleteAnswer(
  tx: PoolClient,
  pollId: string,
  answerId: string
): Promise<boolean> {
  const { rows } = await tx.query(
    'DELETE FROM schedule_poll_answers WHERE poll_id = $1 AND id = $2 RETURNING id',
    [pollId, answerId]
  );
  return rows.length > 0;
}

export async function participantIds(tx: PoolClient, pollId: string): Promise<string[]> {
  const { rows } = await tx.query<{ user_id: string }>(
    'SELECT user_id FROM schedule_poll_answers WHERE poll_id = $1 AND user_id IS NOT NULL',
    [pollId]
  );
  return rows.map((row) => row.user_id);
}

/** One poll with its options and answers. */
export async function loadPoll(token: string): Promise<PollData | null> {
  const rows = await getPostgresInstance().query<PollData>(
    `SELECT p.id, p.user_id AS "userId", p.title, p.description, p.location,
            p.link_access AS "linkAccess", to_char(p.closes_on, '${DAY}') AS "closesOn",
            COALESCE(NULLIF(owner.display_name, ''), '${NO_NAME}') AS "ownerName",
            (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'id', o.id, 'day', to_char(o.day, '${DAY}'),
                      'startTime', to_char(o.start_time, '${CLOCK}'),
                      'endTime', to_char(o.end_time, '${CLOCK}'),
                      'isChosen', o.chosen_at IS NOT NULL)
                    ORDER BY o.day, o.start_time NULLS FIRST, o.end_time NULLS FIRST), '[]')
               FROM schedule_poll_options o WHERE o.poll_id = p.id) AS options,
            (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'id', a.id, 'userId', a.user_id, 'guestSecretHash', a.guest_secret_hash,
                      'name', COALESCE(a.guest_name, NULLIF(person.display_name, ''), '${NO_NAME}'),
                      'votes', (SELECT COALESCE(jsonb_object_agg(v.option_id, v.vote), '{}')
                                  FROM schedule_poll_votes v WHERE v.answer_id = a.id))
                    ORDER BY a.created_at, a.id), '[]')
               FROM schedule_poll_answers a
               LEFT JOIN profiles person ON person.id = a.user_id
              WHERE a.poll_id = p.id) AS answers
       FROM schedule_polls p
       JOIN profiles owner ON owner.id = p.user_id
      WHERE p.share_token = $1 AND p.deleted_at IS NULL`,
    [token]
  );
  return rows[0] ?? null;
}

/** Whether poll `p` lies in a project of person `$n`. */
const inMyProjectsSql = (userParam: string) => `EXISTS (
  SELECT 1 FROM group_content_shares s
   WHERE s.content_type = 'schedule_polls' AND s.content_id = p.id::text
     AND s.group_id IN (${activeProjectsSql(userParam)}))`;

/** The link token of an own poll, or of one shared into a project of this person. */
export async function tokenForPerson(id: string, userId: string): Promise<string | null> {
  if (!isRowId(id)) return null;
  const rows = await getPostgresInstance().query<{ share_token: string }>(
    `SELECT p.share_token FROM schedule_polls p
      WHERE p.id = $1 AND p.deleted_at IS NULL AND (p.user_id = $2 OR ${inMyProjectsSql('$2')})`,
    [id, userId]
  );
  return rows[0]?.share_token ?? null;
}

export async function listPollsFor(userId: string, today: string): Promise<SchedulePollListItem[]> {
  const rows = await getPostgresInstance().query<Omit<SchedulePollListItem, 'status'>>(
    `SELECT p.id, p.share_token AS "shareToken", p.title,
            to_char(p.closes_on, '${DAY}') AS "closesOn", p.user_id = $1 AS "isOwner",
            COALESCE(NULLIF(owner.display_name, ''), '${NO_NAME}') AS "ownerName",
            (SELECT count(*)::int FROM schedule_poll_answers a WHERE a.poll_id = p.id) AS "answerCount",
            o.count AS "optionCount", p.created_at AS "createdAt", o.first_day AS "firstDay", o.last_day AS "lastDay", o.chosen
       FROM schedule_polls p
       JOIN profiles owner ON owner.id = p.user_id
       JOIN LATERAL (
         SELECT count(*)::int AS count, to_char(min(day), '${DAY}') AS first_day,
                to_char(max(day), '${DAY}') AS last_day,
                jsonb_agg(jsonb_build_object('day', to_char(day, '${DAY}'),
                    'startTime', to_char(start_time, '${CLOCK}'),
                    'endTime', to_char(end_time, '${CLOCK}')))
                  FILTER (WHERE chosen_at IS NOT NULL) -> 0 AS chosen
           FROM schedule_poll_options WHERE poll_id = p.id) o ON o.count > 0
      WHERE p.deleted_at IS NULL AND (p.user_id = $1 OR ${inMyProjectsSql('$1')})
      ORDER BY p.created_at DESC, p.id`,
    [userId]
  );
  return rows.map((row) => ({
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    status: pollStatus({ isDecided: row.chosen !== null, closesOn: row.closesOn }, today),
  }));
}

/**
 * The fixed dates from `from` up to, not including, `to`: of own polls, of those
 * shared into a project of this person and of those they answered.
 */
export async function listDecidedPolls(
  userId: string,
  from: string,
  to: string
): Promise<{ shareToken: string; title: string; slot: SchedulePollSlot }[]> {
  return getPostgresInstance().query(
    `SELECT p.share_token AS "shareToken", p.title,
            jsonb_build_object('day', to_char(o.day, '${DAY}'),
              'startTime', to_char(o.start_time, '${CLOCK}'),
              'endTime', to_char(o.end_time, '${CLOCK}')) AS slot
       FROM schedule_polls p
       JOIN schedule_poll_options o ON o.poll_id = p.id AND o.chosen_at IS NOT NULL
      WHERE p.deleted_at IS NULL AND o.day >= $2 AND o.day < $3
        AND (p.user_id = $1 OR ${inMyProjectsSql('$1')}
             OR EXISTS (SELECT 1 FROM schedule_poll_answers a
                         WHERE a.poll_id = p.id AND a.user_id = $1))
      ORDER BY o.day, o.start_time NULLS FIRST, p.id`,
    [userId, from, to]
  );
}

/** The fixed dates from `from` up to, not including, `to` of the polls shared into a project. */
export async function listProjectDecidedPolls(
  groupId: string,
  from: string,
  to: string
): Promise<{ shareToken: string; title: string; slot: SchedulePollSlot }[]> {
  return getPostgresInstance().query(
    `SELECT p.share_token AS "shareToken", p.title,
            jsonb_build_object('day', to_char(o.day, '${DAY}'),
              'startTime', to_char(o.start_time, '${CLOCK}'),
              'endTime', to_char(o.end_time, '${CLOCK}')) AS slot
       FROM schedule_polls p
       JOIN schedule_poll_options o ON o.poll_id = p.id AND o.chosen_at IS NOT NULL
      WHERE p.deleted_at IS NULL AND o.day >= $2 AND o.day < $3
        AND EXISTS (SELECT 1 FROM group_content_shares s
                     WHERE s.content_type = 'schedule_polls' AND s.content_id = p.id::text
                       AND s.group_id = $1)
      ORDER BY o.day, o.start_time NULLS FIRST, p.id`,
    [groupId, from, to]
  );
}

// ── Papierkorb and deletion ─────────────────────────────────────────────────

export const SCHEDULE_POLL_TRASH: OwnedTrashTable = {
  table: 'schedule_polls',
  columns: 'id, title',
};

/** `group_key` of a poll's notifications: to its owner, and to those who answered. */
export const pollNotificationKeys = (id: string) => ({
  answers: `schedule-poll-${id}-answers`,
  decided: `schedule-poll-${id}-decided`,
});

/** Project shares and notifications have no key to the poll, so nothing cascades to them. */
async function removeTraces(id: string): Promise<void> {
  await removeAllGroupShares({ contentType: 'schedule_polls', contentId: id });
  await deleteNotificationGroups(Object.values(pollNotificationKeys(id)));
}

/** Options, answers and votes cascade. */
export async function purgeSchedulePoll(id: string, cutoff: Date | null): Promise<boolean> {
  if ((await deleteTrashedRow(SCHEDULE_POLL_TRASH, id, cutoff)) === null) return false;
  await removeTraces(id);
  return true;
}

/** Polls whose last proposed day lies before `day`, those in the Papierkorb too. */
export async function listPollsEndedBefore(day: string, limit: number): Promise<string[]> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `SELECT p.id FROM schedule_polls p
      WHERE NOT EXISTS (SELECT 1 FROM schedule_poll_options o WHERE o.poll_id = p.id AND o.day >= $1)
      ORDER BY p.created_at LIMIT $2`,
    [day, limit]
  );
  return rows.map((row) => row.id);
}

/** Repeats the condition, so a poll that got a new date in between stays. */
export async function deletePollEndedBefore(id: string, day: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `DELETE FROM schedule_polls p
      WHERE p.id = $1
        AND NOT EXISTS (SELECT 1 FROM schedule_poll_options o WHERE o.poll_id = p.id AND o.day >= $2)
      RETURNING p.id`,
    [id, day]
  );
  if (rows.length === 0) return false;
  await removeTraces(id);
  return true;
}
