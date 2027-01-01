/**
 * The audio of a meeting: one mono mp3 per meeting, from the upload until the
 * owner has reviewed it. An mp3 because recordings of a browser carry neither
 * length nor index, so nobody could jump to a spot in them.
 *
 * It goes on „Übernehmen“, into the Papierkorb and with the account. Whatever
 * happens to the row, `sweepMeetingAudio` ends every file after seven days.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { uploadsPath } from '../../config/uploadsRoot.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { getUserLocale, LOCALE_UNSET } from '../localization/localeCache.js';
import { checkFileExists, getFilePathFromUploadId } from '../subtitler/tusService.js';
import { extractAudio, getDuration } from '../subtitler/videoUploadService.js';
import { isRowId } from '../trash/ownedRowTrash.js';
import { runCapture } from '../videoAi/ffmpegAnalysis.js';
import { transcribeBuffer, type TranscriptionResult } from '../voice/transcriptionRouterService.js';

const log = createLogger('MeetingAudio');

export const MEETING_AUDIO_DIR = uploadsPath('meeting-audio');
export const AUDIO_DAYS = 7;
const CLIP_LIMIT_MS = 30_000;

function fileOf(meetingId: string): string {
  if (!isRowId(meetingId)) throw new Error('Not a meeting id');
  return path.join(MEETING_AUDIO_DIR, `${meetingId}.mp3`);
}

/** false: the upload is gone. The upload itself is the caller's to delete. */
export async function keepAudio(meetingId: string, uploadId: string): Promise<boolean> {
  const upload = getFilePathFromUploadId(uploadId);
  if (!(await checkFileExists(upload))) return false;
  await fs.mkdir(MEETING_AUDIO_DIR, { recursive: true });
  await extractAudio(upload, fileOf(meetingId));
  return true;
}

/** null: the audio is gone. */
export async function transcribeAudio(
  meetingId: string,
  userId: string
): Promise<TranscriptionResult | null> {
  const file = fileOf(meetingId);
  if (!(await checkFileExists(file))) return null;
  const stored = await getUserLocale(userId);
  // It picks the vocabulary of parties and institutions. Nobody is here to ask for the country.
  const locale = stored === null || stored === LOCALE_UNSET ? 'de-DE' : stored;
  return transcribeBuffer(
    await fs.readFile(file),
    'audio.mp3',
    { language: 'de', locale, diarize: true, timestamp_granularities: ['segment'] },
    await getDuration(file)
  );
}

export async function cutClip(meetingId: string, from: number, to: number): Promise<Buffer | null> {
  const file = fileOf(meetingId);
  if (!(await checkFileExists(file))) return null;
  const clip = path.join(os.tmpdir(), `meeting-clip-${randomUUID()}.mp3`);
  try {
    await runCapture(
      [
        '-ss',
        String(from),
        '-t',
        String(to - from),
        '-i',
        file,
        '-c:a',
        'libmp3lame',
        '-q:a',
        '4',
        clip,
      ],
      'meeting-clip',
      CLIP_LIMIT_MS
    );
    return await fs.readFile(clip);
  } finally {
    await fs.rm(clip, { force: true });
  }
}

export const deleteAudio = (meetingId: string): Promise<void> =>
  fs.rm(fileOf(meetingId), { force: true });

/** Before the account goes: the rows cascade, the files do not. */
export async function deleteAudioOfUser(userId: string): Promise<void> {
  // Trashed meetings have no audio any more; asking for them too costs nothing.
  const rows = await getPostgresInstance().query<{ id: string }>(
    'SELECT id FROM meetings WHERE user_id = $1',
    [userId]
  );
  for (const { id } of rows) await deleteAudio(id);
}

export async function sweepMeetingAudio(now: number = Date.now()): Promise<number> {
  const names = await fs.readdir(MEETING_AUDIO_DIR).catch(() => [] as string[]);
  let removed = 0;
  for (const name of names) {
    const file = path.join(MEETING_AUDIO_DIR, name);
    const stat = await fs.stat(file).catch(() => null);
    if (!stat || now - stat.mtimeMs <= AUDIO_DAYS * 24 * 60 * 60 * 1000) continue;
    await fs.rm(file, { force: true });
    removed++;
  }
  if (removed > 0) log.info(`Deleted the audio of ${removed} meeting(s) after ${AUDIO_DAYS} days`);
  return removed;
}
