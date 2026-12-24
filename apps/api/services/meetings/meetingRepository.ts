import {
  type CreateMeetingBody,
  type Meeting,
  type MeetingListItem,
  type MeetingSegment,
} from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { type MeetingRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { cleanupUploadFiles } from '../subtitler/tusService.js';
import { deleteTrashedRow, isRowId, type OwnedTrashTable } from '../trash/ownedRowTrash.js';

import { type MeetingRole, sharedWithSql } from './meetingAccess.js';
import { lastExport } from './meetingBoards.js';

const TIME_ZONE = 'Europe/Berlin';

/** The title until the analysis finds a better one. */
export function defaultTitle(startedAt: Date): string {
  const day = startedAt.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TIME_ZONE,
  });
  const time = startedAt.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
  return `Meeting vom ${day}, ${time}`;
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
> & { summary: string | null; is_owner: boolean };

const LIST_COLUMNS = `m.id, m.slug_suffix, m.title, m.started_at, m.duration_seconds, m.status,
  m.error_step, m.error, m.recording_id, m.source, m.analysis->>'summary' AS summary`;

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

const speakersOf = (transcript: MeetingSegment[]) => [...new Set(transcript.map((s) => s.speaker))];

/** `ref` is the slug suffix or the raw uuid. */
export async function getMeeting(
  ref: string,
  userId: string
): Promise<Meeting | 'not_ready' | null> {
  const rows = await getPostgresInstance().query<
    ListRow & Pick<MeetingRow, 'transcript' | 'analysis'>
  >(
    `SELECT ${LIST_COLUMNS}, m.transcript, m.analysis, m.user_id = $2 AS is_owner
       FROM meetings m
      WHERE m.deleted_at IS NULL AND ${isRowId(ref) ? 'm.id' : 'm.slug_suffix'} = $1
        AND (m.user_id = $2 OR (m.status = 'ready' AND ${sharedWithSql('$2')}))`,
    [ref, userId]
  );
  const row = rows[0];
  if (!row) return null;
  if (row.status !== 'ready' || !row.transcript || !row.analysis) return 'not_ready';
  return {
    ...toListItem(row),
    participants: speakersOf(row.transcript),
    transcript: row.transcript,
    analysis: row.analysis,
    lastExport: await lastExport(row.id, userId),
  };
}

export type ReadyMeetingRow = MeetingRow & {
  transcript: NonNullable<MeetingRow['transcript']>;
  transcript_text: string;
  analysis: NonNullable<MeetingRow['analysis']>;
};

/** The whole row for chat, export and minutes. Notes are in it: only the owner's own work may use them. */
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
          SET status = 'transcribing', upload_id = $3, source = $4, duration_seconds = $5,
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
                           duration_seconds, notes, upload_id, consent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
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
      body.notes?.trim() || null,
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

/** The transcript exists, so only the analysis runs again. */
export async function retryAnalysis(id: string, userId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `UPDATE meetings
        SET status = 'analyzing', attempts = 0, claim_at = NULL, error = NULL, error_step = NULL,
            updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
        AND status = 'failed' AND error_step = 'analysis'
      RETURNING id`,
    [id, userId]
  );
  return rows.length > 0;
}

export const MEETING_TRASH: OwnedTrashTable = { table: 'meetings', columns: 'id, title' };

/** Into the Papierkorb. Audio that was still waiting to be transcribed goes at once. */
export async function trashMeeting(id: string, userId: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query<{ upload_id: string | null }>(
    `WITH live AS (
       SELECT id, upload_id FROM meetings
        WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE
     )
     UPDATE meetings m SET deleted_at = now(), upload_id = NULL
       FROM live WHERE m.id = live.id AND m.deleted_at IS NULL
     RETURNING live.upload_id`,
    [id, userId]
  );
  if (!rows[0]) return false;
  if (rows[0].upload_id) await cleanupUploadFiles(rows[0].upload_id, 'meeting deleted');
  return true;
}

/** Shares, exports and chats go with the row (ON DELETE CASCADE). */
export async function purgeMeeting(id: string, cutoff: Date | null): Promise<boolean> {
  return (await deleteTrashedRow(MEETING_TRASH, id, cutoff)) !== null;
}
