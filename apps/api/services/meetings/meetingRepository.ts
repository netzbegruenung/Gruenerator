import {
  applyReviewChange,
  type CreateMeetingBody,
  type Meeting,
  type MeetingListItem,
  type MeetingReviewChange,
  type MeetingReviewState,
  relabel,
} from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { type MeetingRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { cleanupUploadFiles } from '../subtitler/tusService.js';
import { deleteTrashedRow, isRowId, type OwnedTrashTable } from '../trash/ownedRowTrash.js';

import { type MeetingRole, sharedWithSql } from './meetingAccess.js';
import { deleteAudio } from './meetingAudio.js';
import { lastExport } from './meetingBoards.js';
import { transcriptToText } from './meetingTranscript.js';

const TIME_ZONE = 'Europe/Berlin';

/** How long a recording counts in the calendar while its length is unknown. */
export const ASSUMED_DURATION_SECONDS = 60 * 60;

/** The title until the analysis finds a better one. */
export function defaultTitle(startedAt: Date): string {
  const day = startedAt.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    timeZone: TIME_ZONE,
  });
  const time = startedAt.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
  return `Aufnahme vom ${day}, ${time} Uhr`;
}

type ListRow = Pick<
  MeetingRow,
  | 'id'
  | 'slug_suffix'
  | 'title'
  | 'started_at'
  | 'duration_seconds'
  | 'status'
  | 'error_step'
  | 'error'
  | 'recording_id'
  | 'source'
  | 'voices_named'
  | 'reviewed_at'
> & { summary: string | null; is_owner: boolean; has_audio: boolean };

const LIST_COLUMNS = `m.id, m.slug_suffix, m.title, m.started_at, m.duration_seconds, m.status,
  m.error_step, m.error, m.recording_id, m.source, m.voices_named, m.reviewed_at,
  COALESCE(m.audio_until > now(), FALSE) AS has_audio, m.analysis->>'summary' AS summary`;

function stepOf({ status, voices_named }: ListRow): MeetingListItem['step'] {
  if (status === 'transcribing') return 'transcript';
  if (status === 'analyzing') return voices_named ? 'content' : 'voices';
  return null;
}

function toListItem(row: ListRow): MeetingListItem {
  return {
    id: row.id,
    slugSuffix: row.slug_suffix,
    title: row.title,
    preview: row.summary,
    startedAt: new Date(row.started_at).toISOString(),
    durationSeconds: row.duration_seconds,
    status: row.status,
    errorStep: row.error_step,
    error: row.error,
    isOwner: row.is_owner,
    recordingId: row.is_owner ? row.recording_id : null,
    source: row.source,
    step: stepOf(row),
    isReviewed: row.reviewed_at !== null,
    hasAudio: row.is_owner && row.has_audio,
  };
}

const likePattern = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

/** Own meetings in every state, shared ones once they are ready. */
export async function listMeetings(
  userId: string,
  search: string | null
): Promise<MeetingListItem[]> {
  const term = search?.trim();
  const rows = await getPostgresInstance().query<ListRow>(
    `SELECT ${LIST_COLUMNS}, m.user_id = $1 AS is_owner
       FROM meetings m
      WHERE m.deleted_at IS NULL
        AND (m.user_id = $1 OR (m.status = 'ready' AND ${sharedWithSql('$1')}))
        AND ($2::text IS NULL OR m.title ILIKE $2 OR m.transcript_text ILIKE $2
             OR m.analysis->>'summary' ILIKE $2)
      ORDER BY m.started_at DESC, m.id`,
    [userId, term ? likePattern(term) : null]
  );
  return rows.map(toListItem);
}

/** What `listMeetings` shows, as far as it overlaps `[start, end)`. */
export async function listMeetingsBetween(
  userId: string,
  start: Date,
  end: Date
): Promise<MeetingListItem[]> {
  const rows = await getPostgresInstance().query<ListRow>(
    `SELECT ${LIST_COLUMNS}, m.user_id = $1 AS is_owner
       FROM meetings m
      WHERE m.deleted_at IS NULL
        AND (m.user_id = $1 OR (m.status = 'ready' AND ${sharedWithSql('$1')}))
        AND m.started_at < $3
        AND (m.started_at >= $2
             OR m.started_at + make_interval(secs => COALESCE(m.duration_seconds, $4)) > $2)
      ORDER BY m.started_at, m.id`,
    [userId, start.toISOString(), end.toISOString(), ASSUMED_DURATION_SECONDS]
  );
  return rows.map(toListItem);
}

/**
 * The ready meetings shared with a project that overlap `[start, end)`. The
 * caller has checked that the person is in the project.
 */
export async function listProjectMeetingsBetween(
  groupId: string,
  start: Date,
  end: Date
): Promise<MeetingListItem[]> {
  const rows = await getPostgresInstance().query<ListRow>(
    `SELECT ${LIST_COLUMNS}, FALSE AS is_owner
       FROM meetings m
      WHERE m.deleted_at IS NULL AND m.status = 'ready'
        AND EXISTS (SELECT 1 FROM meeting_shares s WHERE s.meeting_id = m.id AND s.group_id = $1)
        AND m.started_at < $3
        AND (m.started_at >= $2
             OR m.started_at + make_interval(secs => COALESCE(m.duration_seconds, $4)) > $2)
      ORDER BY m.started_at, m.id`,
    [groupId, start.toISOString(), end.toISOString(), ASSUMED_DURATION_SECONDS]
  );
  return rows.map(toListItem);
}

/** `ref` is the slug suffix or the raw uuid. */
export async function getMeeting(
  ref: string,
  userId: string
): Promise<Meeting | 'not_ready' | null> {
  const rows = await getPostgresInstance().query<
    ListRow & Pick<MeetingRow, 'transcript' | 'analysis' | 'voices'>
  >(
    `SELECT ${LIST_COLUMNS}, m.transcript, m.analysis, m.voices, m.user_id = $2 AS is_owner
       FROM meetings m
      WHERE m.deleted_at IS NULL AND ${isRowId(ref) ? 'm.id' : 'm.slug_suffix'} = $1
        AND (m.user_id = $2 OR (m.status = 'ready' AND ${sharedWithSql('$2')}))`,
    [ref, userId]
  );
  const row = rows[0];
  if (!row) return null;
  if (row.status !== 'ready' || !row.transcript || !row.analysis || !row.voices) return 'not_ready';
  return {
    ...toListItem(row),
    voices: row.is_owner ? row.voices : row.voices.map((v) => ({ ...v, isMe: false })),
    transcript: row.transcript,
    analysis: row.analysis,
    lastExport: await lastExport(row.id, userId),
  };
}

export type ReadyMeetingRow = MeetingRow & {
  transcript: NonNullable<MeetingRow['transcript']>;
  transcript_text: string;
  voices: NonNullable<MeetingRow['voices']>;
  analysis: NonNullable<MeetingRow['analysis']>;
};

/** The whole row for chat, export and minutes. */
export async function getMeetingForWork(
  id: string,
  userId: string
): Promise<{ row: ReadyMeetingRow; role: MeetingRole } | null> {
  if (!isRowId(id)) return null;
  const rows = await getPostgresInstance().query<ReadyMeetingRow>(
    `SELECT m.* FROM meetings m
      WHERE m.id = $1 AND m.deleted_at IS NULL AND m.status = 'ready'
        AND (m.user_id = $2 OR ${sharedWithSql('$2')})`,
    [id, userId]
  );
  const row = rows[0];
  return row ? { row, role: row.user_id === userId ? 'owner' : 'reader' } : null;
}

/**
 * Queues a recording. The recording id decides: known, it is the same meeting,
 * and only a failed transcription takes the new upload.
 */
export async function createMeeting(
  userId: string,
  body: CreateMeetingBody
): Promise<{ id: string; slugSuffix: string }> {
  const db = getPostgresInstance();
  for (let attempt = 1; ; attempt++) {
    const inserted = await insert(userId, body).catch((error: unknown) => {
      if (attempt >= 3 || !String((error as Error).message).includes('slug_suffix')) throw error;
      return null;
    });
    if (inserted === null) continue;
    if (inserted[0]) return { id: inserted[0].id, slugSuffix: inserted[0].slug_suffix };

    const restarted = await db.query<{ id: string }>(
      `UPDATE meetings
          SET status = 'transcribing', upload_id = $3, audio_until = NULL, source = $4, duration_seconds = $5,
              attempts = 0, claim_at = NULL,
              error = NULL, error_step = NULL, updated_at = now()
        WHERE user_id = $1 AND recording_id = $2 AND deleted_at IS NULL
          AND status = 'failed' AND error_step = 'transcription'
        RETURNING id`,
      [userId, body.recordingId, body.uploadId, body.source, secondsOf(body)]
    );
    const [known] = await db.query<Pick<MeetingRow, 'id' | 'slug_suffix' | 'upload_id'>>(
      `SELECT id, slug_suffix, upload_id FROM meetings
        WHERE user_id = $1 AND recording_id = $2 AND deleted_at IS NULL`,
      [userId, body.recordingId]
    );
    // Trashed between the two statements: insert it after all.
    if (!known) continue;
    if (restarted.length === 0 && known.upload_id !== body.uploadId) {
      await cleanupUploadFiles(body.uploadId, 'meeting already known');
    }
    return { id: known.id, slugSuffix: known.slug_suffix };
  }
}

const secondsOf = ({ durationSeconds }: CreateMeetingBody) =>
  durationSeconds === null ? null : Math.round(durationSeconds);

function insert(userId: string, body: CreateMeetingBody) {
  const startedAt = new Date(body.startedAt);
  return getPostgresInstance().query<{ id: string; slug_suffix: string }>(
    `INSERT INTO meetings (user_id, slug_suffix, recording_id, title, source, started_at,
                           duration_seconds, upload_id, consent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
     ON CONFLICT (user_id, recording_id) WHERE deleted_at IS NULL DO NOTHING
     RETURNING id, slug_suffix`,
    [
      userId,
      generateSlugSuffix(),
      body.recordingId,
      defaultTitle(startedAt),
      body.source,
      startedAt.toISOString(),
      secondsOf(body),
      body.uploadId,
    ]
  );
}

export async function renameMeeting(id: string, userId: string, title: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `UPDATE meetings SET title = $3, title_is_custom = TRUE, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING id`,
    [id, userId, title]
  );
  return rows.length > 0;
}

/** Goes on with what is there: the transcript, or else the audio. */
export async function retryMeeting(id: string, userId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `UPDATE meetings
        SET status = CASE WHEN transcript IS NULL THEN 'transcribing' ELSE 'analyzing' END,
            attempts = 0, claim_at = NULL, error = NULL, error_step = NULL, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL AND status = 'failed'
        AND (transcript IS NOT NULL OR audio_until > now())
      RETURNING id`,
    [id, userId]
  );
  return rows.length > 0;
}

/** One change of the owner. `refused`: unknown voice or a full list. */
export async function reviewMeeting(
  id: string,
  userId: string,
  change: MeetingReviewChange
): Promise<MeetingReviewState | 'refused' | null> {
  return getPostgresInstance().transaction(async (tx) => {
    // Locked: two quick changes must not overwrite each other.
    const { rows } = await tx.query<
      Pick<ReadyMeetingRow, 'voices' | 'analysis' | 'transcript'> & { owner_name: string | null }
    >(
      `SELECT m.voices, m.analysis, m.transcript, p.display_name AS owner_name
         FROM meetings m JOIN profiles p ON p.id = m.user_id
        WHERE m.id = $1 AND m.user_id = $2 AND m.deleted_at IS NULL AND m.status = 'ready'
          FOR UPDATE OF m`,
      [id, userId]
    );
    const row = rows[0];
    if (!row) return null;
    const next = applyReviewChange(row, change, row.owner_name);
    if (!next) return 'refused';
    await tx.query(
      'UPDATE meetings SET voices = $2, analysis = $3, updated_at = now() WHERE id = $1',
      [id, JSON.stringify(next.voices), JSON.stringify(next.analysis)]
    );
    if (change.kind === 'voice') {
      const transcript = relabel(row.transcript, next.voices);
      await tx.query('UPDATE meetings SET transcript = $2, transcript_text = $3 WHERE id = $1', [
        id,
        JSON.stringify(transcript),
        transcriptToText(transcript),
      ]);
    }
    return next;
  });
}

/** „Übernehmen“: reviewed, and the audio goes. */
export async function acceptMeeting(id: string, userId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `UPDATE meetings
        SET reviewed_at = COALESCE(reviewed_at, now()), audio_until = NULL, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL AND status = 'ready'
      RETURNING id`,
    [id, userId]
  );
  if (!rows[0]) return false;
  await deleteAudio(id);
  return true;
}

/** Only the owner ever hears it, also when the meeting is shared. */
export async function mayHear(id: string, userId: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query<{ id: string }>(
    `SELECT id FROM meetings
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL AND audio_until > now()`,
    [id, userId]
  );
  return rows.length > 0;
}

export const MEETING_TRASH: OwnedTrashTable = { table: 'meetings', columns: 'id, title' };

/** Into the Papierkorb. The audio goes at once and does not come back with the meeting. */
export async function trashMeeting(id: string, userId: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query<{ upload_id: string | null }>(
    `WITH live AS (
       SELECT id, upload_id FROM meetings
        WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE
     )
     UPDATE meetings m SET deleted_at = now(), upload_id = NULL, audio_until = NULL
       FROM live WHERE m.id = live.id AND m.deleted_at IS NULL
     RETURNING live.upload_id`,
    [id, userId]
  );
  if (!rows[0]) return false;
  if (rows[0].upload_id) await cleanupUploadFiles(rows[0].upload_id, 'meeting deleted');
  await deleteAudio(id);
  return true;
}

/** Shares, exports and chats go with the row (ON DELETE CASCADE). */
export async function purgeMeeting(id: string, cutoff: Date | null): Promise<boolean> {
  return (await deleteTrashedRow(MEETING_TRASH, id, cutoff)) !== null;
}
