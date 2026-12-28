/** Against real files and the real ffmpeg: generated tones, nothing is played. */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const root = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const [f, o, p] = [require('node:fs'), require('node:os'), require('node:path')];
  const dir = f.realpathSync(f.mkdtempSync(p.join(o.tmpdir(), 'meeting-audio-'))) as string;
  process.env.UPLOADS_DIR = dir;
  return dir;
});

const transcribeBuffer = vi.hoisted(() => vi.fn());
vi.mock('../voice/transcriptionRouterService.js', () => ({ transcribeBuffer }));
const getUserLocale = vi.hoisted(() => vi.fn<(userId: string) => Promise<string | null>>());
vi.mock('../localization/localeCache.js', () => ({ getUserLocale, LOCALE_UNSET: 'unset' }));

const audio = await import('./meetingAudio.js');

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const upload = (name: string, seconds: number, codec: string[]) => {
  const dir = path.join(root, 'tus-temp');
  fs.mkdirSync(dir, { recursive: true });
  execFileSync(
    'ffmpeg',
    ['-f', 'lavfi', '-i', `sine=440:duration=${seconds}`, ...codec, path.join(dir, name)],
    { stdio: 'ignore' }
  );
};
const fileOf = (id: string) => path.join(audio.MEETING_AUDIO_DIR, `${id}.mp3`);
const lengthOf = (file: string) =>
  Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      file,
    ])
  );

beforeEach(() => fs.rmSync(audio.MEETING_AUDIO_DIR, { recursive: true, force: true }));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe.skipIf(!hasFfmpeg)('meeting audio', () => {
  it('keeps a browser recording without a length as a file that can be played in parts', async () => {
    // Piped like MediaRecorder writes it: no duration, no index.
    fs.mkdirSync(path.join(root, 'tus-temp'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'tus-temp', 'live'),
      execFileSync(
        'ffmpeg',
        [
          '-f',
          'lavfi',
          '-i',
          'sine=440:duration=30',
          '-c:a',
          'libopus',
          '-live',
          '1',
          '-f',
          'webm',
          '-',
        ],
        { stdio: ['ignore', 'pipe', 'ignore'] }
      )
    );
    const id = randomUUID();
    expect(await audio.keepAudio(id, 'live')).toBe(true);
    expect(lengthOf(fileOf(id))).toBeGreaterThan(29);

    const clip = await audio.cutClip(id, 20, 25);
    const file = path.join(os.tmpdir(), `${id}.mp3`);
    fs.writeFileSync(file, clip ?? '');
    expect(lengthOf(file)).toBeCloseTo(5, 0);
    fs.rmSync(file);
  });

  it.each([
    ['de-AT', 'de-AT'],
    ['de-DE', 'de-DE'],
    ['unset', 'de-DE'],
    [null, 'de-DE'],
  ])('transcribes with the vocabulary of the owner: %s', async (stored, locale) => {
    getUserLocale.mockResolvedValue(stored);
    const id = randomUUID();
    upload(id, 1, ['-f', 'mp3']);
    await audio.keepAudio(id, id);
    await audio.transcribeAudio(id, 'u1');
    expect(getUserLocale).toHaveBeenLastCalledWith('u1');
    const options = transcribeBuffer.mock.lastCall?.[2] as Record<string, unknown>;
    expect(options).toMatchObject({ locale, diarize: true });
    // As `contextBias` it would leave Voxtral without a fallback.
    expect(options).not.toHaveProperty('contextBias');
  });

  it('says so when the upload is gone, and has no clip without a file', async () => {
    expect(await audio.keepAudio(randomUUID(), 'weg')).toBe(false);
    expect(await audio.cutClip(randomUUID(), 0, 5)).toBeNull();
  });

  it('deletes for good, also twice', async () => {
    const id = randomUUID();
    upload('kurz', 1, ['-f', 'mp3']);
    await audio.keepAudio(id, 'kurz');
    await audio.deleteAudio(id);
    await audio.deleteAudio(id);
    expect(fs.existsSync(fileOf(id))).toBe(false);
  });
});

it('sweeps what is older than seven days, whatever the database says', async () => {
  const [old, fresh] = [randomUUID(), randomUUID()];
  fs.mkdirSync(audio.MEETING_AUDIO_DIR, { recursive: true });
  const now = Date.now();
  for (const [id, days] of [
    [old, 7.01],
    [fresh, 6.9],
  ] as const) {
    fs.writeFileSync(fileOf(id), 'x');
    const at = new Date(now - days * 24 * 60 * 60 * 1000);
    fs.utimesSync(fileOf(id), at, at);
  }
  expect(await audio.sweepMeetingAudio(now)).toBe(1);
  expect(fs.existsSync(fileOf(old))).toBe(false);
  expect(fs.existsSync(fileOf(fresh))).toBe(true);
});

it('never builds a path from something that is not an id', async () => {
  await expect(audio.cutClip('../tus-temp/x', 0, 5)).rejects.toThrow();
});
