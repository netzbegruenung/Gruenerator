/**
 * Turns an uploaded recording into transcript, summary, decisions and tasks.
 *
 * `meetings` is the queue, claimed with `FOR UPDATE SKIP LOCKED`, one meeting
 * per tick and process. The claim is renewed while the work runs, so a two-hour
 * recording is not taken over by a second process.
 *
 * The upload becomes the meeting's own audio first (meetingAudio.ts), which
 * outlives failed tries and the evaluation. What is stored is never paid for
 * twice; attempts count for the transcript and for the rest separately.
 */
import {
  type MeetingAnalysis,
  type MeetingErrorStep,
  type MeetingSegment,
  type MeetingVoice,
  relabel,
} from '@gruenerator/contracts';
import { slugifyName } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { runWithUsageContext } from '../../utils/usageContext.js';
import { createNotification } from '../notifications/NotificationService.js';
import { cleanupUploadFiles } from '../subtitler/tusService.js';
import { identifySpeakers } from '../voice/protokollService.js';
import { type TranscriptionResult } from '../voice/transcriptionRouterService.js';
import { type MeetingReading, readMeeting } from '../voice/transcriptReader.js';

import {
  AUDIO_DAYS,
  deleteAudio,
  keepAudio,
  sweepMeetingAudio,
  transcribeAudio,
} from './meetingAudio.js';
import {
  spokenNames,
  toMeetingAnalysis,
  toMeetingTranscript,
  transcriptToText,
} from './meetingTranscript.js';

const log = createLogger('MeetingWorker');

export const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 10 * 60 * 1000;
/** Pause after the first and the second failed try: a provider may be down for minutes. */
const RETRY_AFTER_MS = [60 * 1000, 5 * 60 * 1000];
const RENEW_CLAIM_MS = 60 * 1000;
const TICK_INTERVAL_MS = 5_000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

const NOTHING_HEARD = 'In der Aufnahme war nichts zu verstehen.';
const STEP_FAILED: Record<MeetingErrorStep, string> = {
  transcription: 'Die Transkription hat nicht geklappt.',
  analysis: 'Die Auswertung hat nicht geklappt.',
};

export interface ClaimedMeeting {
  id: string;
  user_id: string;
  /** Set until the upload has become the meeting's own audio. */
  upload_id: string | null;
  transcript: MeetingSegment[] | null;
  voices: MeetingVoice[] | null;
  voices_named: boolean;
  attempts: number;
}

/** The writes answer false once the meeting is in the Papierkorb or another worker was faster. */
export interface MeetingWorkerDeps {
  /** false: the upload is gone, trying again is pointless. */
  keepAudio: (id: string, uploadId: string) => Promise<boolean>;
  /** null: the audio is gone. */
  transcribe: (id: string, userId: string) => Promise<TranscriptionResult | null>;
  nameVoices: (diarizedText: string) => Promise<Record<string, string>>;
  analyse: (transcript: MeetingSegment[]) => Promise<MeetingReading>;
  deleteUpload: (uploadId: string) => Promise<void>;
  deleteAudio: (id: string) => Promise<void>;
  saveAudio: (id: string) => Promise<boolean>;
  saveTranscript: (
    id: string,
    voices: MeetingVoice[],
    transcript: MeetingSegment[],
    durationSeconds: number
  ) => Promise<boolean>;
  saveVoices: (
    id: string,
    voices: MeetingVoice[],
    transcript: MeetingSegment[]
  ) => Promise<boolean>;
  finish: (id: string, title: string, analysis: MeetingAnalysis) => Promise<boolean>;
  fail: (id: string, step: MeetingErrorStep, message: string) => Promise<boolean>;
  /** Frees the claim after the pause that follows try number `attempts`. */
  release: (id: string, attempts: number) => Promise<boolean>;
  renew: (id: string) => Promise<boolean>;
  notify: (meeting: { id: string; user_id: string }, outcome: 'ready' | 'failed') => Promise<void>;
}

/** Another try would end the same way. */
class FinalError extends Error {}

interface Spoken {
  voices: MeetingVoice[];
  transcript: MeetingSegment[];
}

/** null: the meeting was deleted meanwhile. */
async function transcribeStep(
  row: ClaimedMeeting,
  deps: MeetingWorkerDeps
): Promise<Spoken | null> {
  if (row.upload_id) {
    if (!(await deps.keepAudio(row.id, row.upload_id))) {
      throw new FinalError(STEP_FAILED.transcription);
    }
    const saved = await deps.saveAudio(row.id);
    await deps.deleteUpload(row.upload_id);
    row.upload_id = null;
    if (!saved) {
      await deps.deleteAudio(row.id);
      return null;
    }
  }
  const heard = await deps.transcribe(row.id, row.user_id);
  if (!heard) throw new FinalError(STEP_FAILED.transcription);
  const { voices, transcript } = toMeetingTranscript(heard);
  if (transcript.length === 0) throw new FinalError(NOTHING_HEARD);

  const seconds = Math.round(transcript.at(-1)?.end ?? 0);
  return (await deps.saveTranscript(row.id, voices, transcript, seconds))
    ? { voices, transcript }
    : null;
}

/** Only names that are said in the meeting. Without any, the voices stay numbered. */
async function nameStep(id: string, spoken: Spoken, deps: MeetingWorkerDeps): Promise<Spoken> {
  const tagged = spoken.transcript.map((s) => `[${s.voice}] ${s.text}`).join('\n\n');
  const found = await deps.nameVoices(tagged).catch((error: Error) => {
    log.warn(`Meeting ${id}: voices stay unnamed (${error.message})`);
    return {};
  });
  const names = spokenNames(found, spoken.transcript.map((s) => s.text).join(' '));
  const voices = spoken.voices.map((v) => ({ ...v, name: v.name ?? names[v.id] ?? null }));
  const transcript = relabel(spoken.transcript, voices);
  await deps.saveVoices(id, voices, transcript);
  return { voices, transcript };
}

async function failFor(
  row: ClaimedMeeting,
  step: MeetingErrorStep,
  message: string,
  deps: MeetingWorkerDeps
): Promise<void> {
  const saved = await deps.fail(row.id, step, message);
  if (row.upload_id) await deps.deleteUpload(row.upload_id);
  if (saved) await deps.notify(row, 'failed');
}

export async function processMeeting(
  claimed: ClaimedMeeting,
  deps: MeetingWorkerDeps
): Promise<void> {
  const row = { ...claimed };
  let spoken: Spoken | null =
    row.transcript && row.voices ? { transcript: row.transcript, voices: row.voices } : null;
  if (!spoken) {
    try {
      spoken = await transcribeStep(row, deps);
    } catch (error) {
      const final = error instanceof FinalError;
      if (!final) report(row, 'transcription', error);
      if (!final && row.attempts < MAX_ATTEMPTS) {
        await deps.release(row.id, row.attempts);
        return;
      }
      const message = final ? error.message : STEP_FAILED.transcription;
      await failFor(row, 'transcription', message, deps);
      return;
    }
    if (!spoken) return;
    // The tries so far belonged to the transcription.
    row.attempts = 1;
  }

  try {
    if (!row.voices_named) spoken = await nameStep(row.id, spoken, deps);
    const reading = await deps.analyse(spoken.transcript);
    const analysis = toMeetingAnalysis(reading, spoken.voices);
    if (await deps.finish(row.id, reading.title, analysis)) await deps.notify(row, 'ready');
  } catch (error) {
    report(row, 'analysis', error);
    if (row.attempts < MAX_ATTEMPTS) await deps.release(row.id, row.attempts);
    else await failFor(row, 'analysis', STEP_FAILED.analysis, deps);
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
  RETURNING m.id, m.user_id, m.upload_id, m.transcript, m.voices, m.voices_named, m.attempts`;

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
  RETURNING m.id, m.user_id, dead.upload_id`;

export async function drainMeetings(deps: MeetingWorkerDeps = defaultDeps()): Promise<boolean> {
  const db = getPostgresInstance();
  const limits = [MAX_ATTEMPTS, String(STALE_CLAIM_MS)];
  const dead = await db.query<Pick<ClaimedMeeting, 'id' | 'user_id' | 'upload_id'>>(GIVE_UP_SQL, [
    ...limits,
    STEP_FAILED.transcription,
    STEP_FAILED.analysis,
  ]);
  for (const row of dead) {
    if (row.upload_id) await deps.deleteUpload(row.upload_id);
    await deps.notify(row, 'failed');
  }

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

const MESSAGES = {
  ready: {
    type: 'meeting_ready',
    title: 'Dein Meeting ist ausgewertet',
    body: (title: string) => `„${title}“ ist fertig. Schau kurz drüber.`,
  },
  failed: {
    type: 'meeting_failed',
    title: 'Auswertung fehlgeschlagen',
    body: (title: string) => `„${title}“ konnte nicht ausgewertet werden.`,
  },
} as const;

async function notify(
  { id, user_id }: { id: string; user_id: string },
  outcome: keyof typeof MESSAGES
): Promise<void> {
  try {
    const [meeting] = await getPostgresInstance().query<{ title: string; slug_suffix: string }>(
      'SELECT title, slug_suffix FROM meetings WHERE id = $1 AND deleted_at IS NULL',
      [id]
    );
    if (!meeting) return;
    const { type, title, body } = MESSAGES[outcome];
    await createNotification({
      userId: user_id,
      type,
      title,
      body: body(meeting.title),
      metadata: { meetingId: id },
      actionUrl:
        outcome === 'ready'
          ? `/meetings/${slugifyName(meeting.title, 'meeting')}-${meeting.slug_suffix}/pruefen`
          : '/meetings',
    });
  } catch (error) {
    reportBackgroundError(error, { job: 'meeting-notify', meetingId: id });
  }
}

export function defaultDeps(): MeetingWorkerDeps {
  const db = getPostgresInstance();
  const wrote = async (sql: string, params: unknown[]) =>
    (await db.query<{ id: string }>(sql, params)).length > 0;
  return {
    keepAudio,
    transcribe: transcribeAudio,
    nameVoices: (text) => identifySpeakers(text, { namesOnly: true }),
    analyse: readMeeting,
    deleteUpload: async (uploadId) => {
      await cleanupUploadFiles(uploadId, 'meeting processed');
    },
    deleteAudio,
    saveAudio: (id) =>
      wrote(
        `UPDATE meetings
            SET upload_id = NULL, audio_until = now() + $2::interval, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, `${AUDIO_DAYS} days`]
      ),
    saveTranscript: (id, voices, transcript, durationSeconds) =>
      wrote(
        `UPDATE meetings
            SET voices = $2, transcript = $3, transcript_text = $4,
                duration_seconds = COALESCE(duration_seconds, $5),
                status = 'analyzing', attempts = 1, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL AND status = 'transcribing' RETURNING id`,
        [
          id,
          JSON.stringify(voices),
          JSON.stringify(transcript),
          transcriptToText(transcript),
          durationSeconds,
        ]
      ),
    saveVoices: (id, voices, transcript) =>
      wrote(
        `UPDATE meetings
            SET voices = $2, transcript = $3, transcript_text = $4, voices_named = TRUE,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL AND status = 'analyzing' RETURNING id`,
        [id, JSON.stringify(voices), JSON.stringify(transcript), transcriptToText(transcript)]
      ),
    finish: (id, title, analysis) =>
      wrote(
        `UPDATE meetings
            SET analysis = $2, title = CASE WHEN title_is_custom THEN title ELSE $3 END,
                status = 'ready', error = NULL, error_step = NULL, claim_at = NULL,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL AND status = 'analyzing' RETURNING id`,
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
    notify,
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

const audioSweep = createIntervalWorker({
  name: 'MeetingAudioSweep',
  intervalMs: SWEEP_INTERVAL_MS,
  initialDelayMs: 60_000,
  tick: async () => {
    await sweepMeetingAudio();
  },
});

export function startMeetingWorker(): void {
  worker.start();
  audioSweep.start();
}
