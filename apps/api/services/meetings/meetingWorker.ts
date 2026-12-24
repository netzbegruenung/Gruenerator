/**
 * Turns an uploaded recording into transcript, summary, decisions and tasks.
 *
 * `meetings` is the queue, claimed with `FOR UPDATE SKIP LOCKED`, one meeting
 * per tick and process. The claim is renewed while the work runs, so a two-hour
 * recording is not taken over by a second process.
 *
 * The audio is only needed for the transcript: it is deleted as soon as that is
 * stored, after the last failed try, and when the meeting is deleted meanwhile.
 * A stored transcript is never paid for twice; attempts count per step.
 */
import fs from 'fs';

import {
  MAX_AUDIO_BYTES,
  type MeetingAnalysis,
  type MeetingErrorStep,
  type MeetingSegment,
  type MeetingSource,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { runWithUsageContext } from '../../utils/usageContext.js';
import { sanitizeFilename } from '../../utils/validation/security.js';
import {
  checkFileExists,
  cleanupUploadFiles,
  getFilePathFromUploadId,
  getUploadStatus,
} from '../subtitler/tusService.js';
import { identifySpeakers } from '../voice/protokollService.js';
import {
  extractAudioFromVideoPath,
  isVideoFile,
  transcribeBuffer,
  type TranscriptionResult,
} from '../voice/transcriptionRouterService.js';
import { readMeeting } from '../voice/transcriptReader.js';

import { toMeetingTranscript, transcriptToText } from './meetingTranscript.js';

const log = createLogger('MeetingWorker');

export const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 10 * 60 * 1000;
/** Pause after the first and the second failed try: a provider may be down for minutes. */
const RETRY_AFTER_MS = [60 * 1000, 5 * 60 * 1000];
const RENEW_CLAIM_MS = 60 * 1000;
const TICK_INTERVAL_MS = 5_000;

const NOTHING_HEARD = 'In der Aufnahme war nichts zu verstehen.';
const STEP_FAILED: Record<MeetingErrorStep, string> = {
  transcription: 'Die Transkription hat nicht geklappt.',
  analysis: 'Die Auswertung hat nicht geklappt.',
};

export interface ClaimedMeeting {
  id: string;
  user_id: string;
  source: MeetingSource;
  upload_id: string | null;
  duration_seconds: number | null;
  transcript: MeetingSegment[] | null;
  transcript_text: string | null;
  attempts: number;
}

/** The writes answer false once the meeting is in the Papierkorb. */
export interface MeetingWorkerDeps {
  /** null: the audio is gone, trying again is pointless. */
  transcribe: (
    uploadId: string,
    knownDurationSeconds: number | null
  ) => Promise<TranscriptionResult | null>;
  nameSpeakers: (diarizedText: string) => Promise<Record<string, string>>;
  analyse: (transcriptText: string) => Promise<MeetingAnalysis & { title: string }>;
  deleteAudio: (uploadId: string) => Promise<void>;
  saveTranscript: (
    id: string,
    transcript: MeetingSegment[],
    text: string,
    durationSeconds: number
  ) => Promise<boolean>;
  finish: (id: string, title: string, analysis: MeetingAnalysis) => Promise<boolean>;
  fail: (id: string, step: MeetingErrorStep, message: string) => Promise<boolean>;
  /** Frees the claim after the pause that follows try number `attempts`. */
  release: (id: string, attempts: number) => Promise<boolean>;
  renew: (id: string) => Promise<boolean>;
}

/** Another try would end the same way. */
class FinalError extends Error {}

/** The stored text, or null when the meeting was deleted meanwhile. */
async function transcribeStep(
  row: ClaimedMeeting,
  deps: MeetingWorkerDeps
): Promise<string | null> {
  if (!row.upload_id) throw new FinalError(STEP_FAILED.transcription);
  // MediaRecorder files carry no length, so the measured one has to travel along:
  // without it a recording over the provider limit would not be split.
  const known = row.source === 'upload' ? null : row.duration_seconds;
  const heard = await deps.transcribe(row.upload_id, known);
  if (!heard) throw new FinalError(STEP_FAILED.transcription);

  const names = await deps.nameSpeakers(heard.text).catch((error: Error) => {
    log.warn(`Meeting ${row.id}: speakers stay unnamed (${error.message})`);
    return {};
  });
  const transcript = toMeetingTranscript(heard, names);
  if (transcript.length === 0) throw new FinalError(NOTHING_HEARD);

  const text = transcriptToText(transcript);
  const seconds = row.duration_seconds ?? Math.round(transcript.at(-1)?.end ?? 0);
  const saved = await deps.saveTranscript(row.id, transcript, text, seconds);
  await deps.deleteAudio(row.upload_id);
  return saved ? text : null;
}

export async function processMeeting(row: ClaimedMeeting, deps: MeetingWorkerDeps): Promise<void> {
  let text = row.transcript ? row.transcript_text : null;
  if (text === null) {
    try {
      text = await transcribeStep(row, deps);
    } catch (error) {
      const final = error instanceof FinalError;
      if (!final) report(row, 'transcription', error);
      if (!final && row.attempts < MAX_ATTEMPTS) {
        await deps.release(row.id, row.attempts);
        return;
      }
      await deps.fail(row.id, 'transcription', final ? error.message : STEP_FAILED.transcription);
      if (row.upload_id) await deps.deleteAudio(row.upload_id);
      return;
    }
    if (text === null) return;
    // The tries so far belonged to the transcription.
    row = { ...row, attempts: 1 };
  }

  try {
    const { title, ...analysis } = await deps.analyse(text);
    await deps.finish(row.id, title, analysis);
  } catch (error) {
    report(row, 'analysis', error);
    if (row.attempts < MAX_ATTEMPTS) await deps.release(row.id, row.attempts);
    else await deps.fail(row.id, 'analysis', STEP_FAILED.analysis);
  }
}

function report(row: ClaimedMeeting, step: MeetingErrorStep, error: unknown): void {
  log.warn(`Meeting ${row.id}: ${step} attempt ${row.attempts} failed`);
  reportBackgroundError(error, { job: 'meeting', meetingId: row.id, step, attempt: row.attempts });
}

const CLAIM_SQL = `UPDATE meetings m
    SET claim_at = now(), attempts = m.attempts + 1
  WHERE m.id = (
    SELECT id FROM meetings
     WHERE status IN ('transcribing', 'analyzing')
       AND deleted_at IS NULL
       AND attempts < $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
     ORDER BY created_at
       FOR UPDATE SKIP LOCKED
     LIMIT 1
  ) AND m.deleted_at IS NULL
  RETURNING m.id, m.user_id, m.source, m.upload_id, m.duration_seconds, m.transcript,
            m.transcript_text, m.attempts`;

/** Out of attempts after a crash: the claim went stale without an outcome. */
const GIVE_UP_SQL = `WITH dead AS (
    SELECT id, upload_id FROM meetings
     WHERE status IN ('transcribing', 'analyzing')
       AND deleted_at IS NULL
       AND attempts >= $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
       FOR UPDATE SKIP LOCKED
  )
  UPDATE meetings m
     SET status = 'failed', claim_at = NULL, upload_id = NULL, updated_at = now(),
         error_step = CASE WHEN m.transcript IS NULL THEN 'transcription' ELSE 'analysis' END,
         error = CASE WHEN m.transcript IS NULL THEN $3 ELSE $4 END
    FROM dead
   WHERE m.id = dead.id AND m.deleted_at IS NULL
  RETURNING dead.upload_id`;

export async function drainMeetings(deps: MeetingWorkerDeps = defaultDeps()): Promise<boolean> {
  const db = getPostgresInstance();
  const limits = [MAX_ATTEMPTS, String(STALE_CLAIM_MS)];
  const dead = await db.query<{ upload_id: string | null }>(GIVE_UP_SQL, [
    ...limits,
    STEP_FAILED.transcription,
    STEP_FAILED.analysis,
  ]);
  for (const { upload_id } of dead) if (upload_id) await deps.deleteAudio(upload_id);

  const [row] = await db.query<ClaimedMeeting>(CLAIM_SQL, limits);
  if (!row) return false;
  const heartbeat = setInterval(() => {
    deps.renew(row.id).catch((error: unknown) => {
      log.warn(`Meeting ${row.id}: claim not renewed (${(error as Error).message})`);
    });
  }, RENEW_CLAIM_MS);
  try {
    await runWithUsageContext(
      { req: { user: { id: row.user_id } }, feature: 'transkription' },
      () => processMeeting(row, deps)
    );
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

async function transcribeUpload(
  uploadId: string,
  knownDurationSeconds: number | null
): Promise<TranscriptionResult | null> {
  const filePath = getFilePathFromUploadId(uploadId);
  if (!(await checkFileExists(filePath))) return null;
  const { metadata } = await getUploadStatus(uploadId);
  const meta = metadata?.metadata as Record<string, string> | undefined;
  const filename = sanitizeFilename(meta?.filename || 'audio.mp3', 'audio.mp3');
  const options = {
    language: 'de',
    diarize: true,
    timestamp_granularities: ['segment' as const],
  };
  if (isVideoFile(meta?.filetype ?? '')) {
    const audio = await extractAudioFromVideoPath(filePath, filename);
    return transcribeBuffer(audio.buffer, audio.filename, options, audio.durationSeconds);
  }
  // Audio is read into memory whole; the upload route allows video sizes for both.
  if ((metadata?.size ?? 0) > MAX_AUDIO_BYTES) return null;
  const buffer = await fs.promises.readFile(filePath);
  return transcribeBuffer(buffer, filename, options, knownDurationSeconds);
}

export function defaultDeps(): MeetingWorkerDeps {
  const db = getPostgresInstance();
  const wrote = async (sql: string, params: unknown[]) =>
    (await db.query<{ id: string }>(sql, params)).length > 0;
  return {
    transcribe: transcribeUpload,
    nameSpeakers: identifySpeakers,
    analyse: readMeeting,
    deleteAudio: async (uploadId) => {
      await cleanupUploadFiles(uploadId, 'meeting processed');
    },
    saveTranscript: (id, transcript, text, durationSeconds) =>
      wrote(
        `UPDATE meetings
            SET transcript = $2, transcript_text = $3, duration_seconds = $4, upload_id = NULL,
                status = 'analyzing', attempts = 1, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, JSON.stringify(transcript), text, durationSeconds]
      ),
    finish: (id, title, analysis) =>
      wrote(
        `UPDATE meetings
            SET analysis = $2, title = CASE WHEN title_is_custom THEN title ELSE $3 END,
                status = 'ready', error = NULL, error_step = NULL, claim_at = NULL,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, JSON.stringify(analysis), title]
      ),
    fail: (id, step, message) =>
      wrote(
        `UPDATE meetings
            SET status = 'failed', error_step = $2, error = $3, upload_id = NULL, claim_at = NULL,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, step, message]
      ),
    // The claim is left to go stale once the pause is over.
    release: (id, attempts) =>
      wrote(
        `UPDATE meetings
            SET claim_at = now() - ($2::text || ' milliseconds')::interval, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, String(STALE_CLAIM_MS - (RETRY_AFTER_MS[attempts - 1] ?? 0))]
      ),
    renew: (id) =>
      wrote(
        `UPDATE meetings SET claim_at = now()
          WHERE id = $1 AND deleted_at IS NULL AND claim_at IS NOT NULL RETURNING id`,
        [id]
      ),
  };
}

const worker = createIntervalWorker({
  name: 'Meetings',
  intervalMs: TICK_INTERVAL_MS,
  initialDelayMs: 20_000,
  tick: async () => {
    await drainMeetings();
  },
});

export function startMeetingWorker(): void {
  worker.start();
}
