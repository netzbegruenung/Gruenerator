import { type MeetingSegment } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => log }));
const reported = vi.hoisted(() => vi.fn());
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: reported }));

const { MAX_ATTEMPTS, processMeeting } = await import('./meetingWorker.js');
type Deps = import('./meetingWorker.js').MeetingWorkerDeps;
type Row = import('./meetingWorker.js').ClaimedMeeting;

const row = (over: Partial<Row> = {}): Row => ({
  id: 'm1',
  user_id: 'u1',
  source: 'browser',
  upload_id: 'up',
  duration_seconds: 7500,
  transcript: null,
  transcript_text: null,
  attempts: 1,
  ...over,
});
const heard = {
  text: '[speaker_0] Geheimes Wort',
  hasTimestamps: true,
  segments: [{ start: 0, end: 90.4, text: 'Geheimes Wort', speakerId: 'speaker_0' }],
};
const stored: MeetingSegment[] = [{ start: 0, end: 1, speaker: 'Mira', text: 'Hallo' }];

let steps: string[];
let deps: { [K in keyof Deps]: ReturnType<typeof vi.fn> };

/** Every write reports whether the row was still there. */
const step = <T>(name: string, result: T) =>
  vi.fn(async () => {
    steps.push(name);
    return result;
  });

beforeEach(() => {
  vi.clearAllMocks();
  steps = [];
  deps = {
    transcribe: step('transcribe', heard),
    nameSpeakers: step('names', { speaker_0: 'Mira' }),
    analyse: step('analyse', {
      title: 'Haushalt',
      summary: 'S',
      topics: [],
      decisions: [],
      tasks: [],
    }),
    deleteAudio: step('deleteAudio', undefined),
    saveTranscript: step('saveTranscript', true),
    finish: step('finish', true),
    fail: step('fail', true),
    release: step('release', true),
    renew: step('renew', true),
  };
});
const run = (r = row()) => processMeeting(r, deps as unknown as Deps);

describe('processMeeting', () => {
  it('transcribes, deletes the audio and only then analyses', async () => {
    await run();
    expect(steps).toEqual([
      'transcribe',
      'names',
      'saveTranscript',
      'deleteAudio',
      'analyse',
      'finish',
    ]);
    expect(deps.saveTranscript).toHaveBeenCalledWith(
      'm1',
      [{ start: 0, end: 90.4, speaker: 'Mira', text: 'Geheimes Wort' }],
      'Mira: Geheimes Wort',
      7500
    );
    expect(deps.analyse).toHaveBeenCalledWith('Mira: Geheimes Wort');
  });

  it('passes the length the browser measured, its files do not carry one', async () => {
    await run();
    expect(deps.transcribe).toHaveBeenCalledWith('up', 7500);
    await run(row({ source: 'upload' }));
    expect(deps.transcribe).toHaveBeenLastCalledWith('up', null);
  });

  it('takes the length from the transcript when none is known', async () => {
    await run(row({ source: 'upload', duration_seconds: null }));
    expect(deps.saveTranscript.mock.calls[0]?.[3]).toBe(90);
  });

  it('goes on without names when they cannot be found', async () => {
    deps.nameSpeakers.mockRejectedValue(new Error('down'));
    await run();
    expect(deps.saveTranscript.mock.calls[0]?.[2]).toBe('Sprecher*in 1: Geheimes Wort');
  });

  it('never transcribes twice', async () => {
    await run(row({ transcript: stored, transcript_text: 'Mira: Hallo', upload_id: null }));
    expect(steps).toEqual(['analyse', 'finish']);
    expect(deps.analyse).toHaveBeenCalledWith('Mira: Hallo');
  });

  it('keeps the audio for another try, deletes it after the last', async () => {
    deps.transcribe.mockRejectedValue(new Error('provider down'));
    await run();
    expect(steps).toEqual(['release']);
    steps = [];
    await run(row({ attempts: MAX_ATTEMPTS }));
    expect(steps).toEqual(['fail', 'deleteAudio']);
    expect(deps.fail).toHaveBeenCalledWith(
      'm1',
      'transcription',
      'Die Transkription hat nicht geklappt.'
    );
  });

  it('fails the analysis on its own after the last try', async () => {
    deps.analyse.mockRejectedValue(new Error('provider down'));
    const again = { transcript: stored, transcript_text: 'Mira: Hallo', upload_id: null };
    await run(row(again));
    expect(steps).toEqual(['release']);
    await run(row({ ...again, attempts: MAX_ATTEMPTS }));
    expect(deps.fail).toHaveBeenCalledWith('m1', 'analysis', 'Die Auswertung hat nicht geklappt.');
  });

  it.each([
    { text: '', hasTimestamps: true, segments: [] },
    { text: ' ', hasTimestamps: true, segments: [{ start: 0, end: 1, text: ' ' }] },
  ])('ends at once when nothing was said', async (silence) => {
    deps.transcribe.mockResolvedValue(silence);
    await run();
    expect(deps.fail).toHaveBeenCalledWith(
      'm1',
      'transcription',
      'In der Aufnahme war nichts zu verstehen.'
    );
    expect(steps).toContain('deleteAudio');
    expect(deps.analyse).not.toHaveBeenCalled();
  });

  it('ends at once when the audio is gone', async () => {
    deps.transcribe.mockResolvedValue(null);
    await run();
    expect(steps).toEqual(['fail', 'deleteAudio']);
    await run(row({ upload_id: null }));
    expect(deps.fail).toHaveBeenCalledTimes(2);
  });

  it('stops and deletes the audio when the meeting was deleted meanwhile', async () => {
    deps.saveTranscript.mockResolvedValue(false);
    await run();
    expect(deps.deleteAudio).toHaveBeenCalled();
    expect(deps.analyse).not.toHaveBeenCalled();
  });

  it('writes nothing that was said into the logs', async () => {
    deps.analyse.mockRejectedValue(new Error('provider down'));
    await run();
    await run(row({ attempts: MAX_ATTEMPTS }));
    const logged = JSON.stringify([
      ...Object.values(log).flatMap((fn) => fn.mock.calls),
      ...reported.mock.calls.map(([error, context]) => [String(error), context]),
    ]);
    expect(logged).not.toContain('Geheimes');
  });
});
