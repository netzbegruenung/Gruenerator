import { type MeetingSegment, type MeetingVoice } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => log }));
const reported = vi.hoisted(() => vi.fn());
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: reported }));

const { MAX_ATTEMPTS, processMeeting } = await import('./meetingWorker.js');
type Deps = import('./meetingWorker.js').MeetingWorkerDeps;
type Row = import('./meetingWorker.js').ClaimedMeeting;

const voices: MeetingVoice[] = [{ id: 'speaker_0', name: null, isMe: false }];
const stored: MeetingSegment[] = [
  {
    start: 0,
    end: 90.4,
    voice: 'speaker_0',
    speaker: 'Stimme 1',
    text: 'Mira hier. Geheimes Wort',
  },
];
const row = (over: Partial<Row> = {}): Row => ({
  id: 'm1',
  user_id: 'u1',
  upload_id: 'up',
  transcript: null,
  voices: null,
  voices_named: false,
  attempts: 1,
  ...over,
});
const transcribed = { upload_id: null, transcript: stored, voices };
const heard = {
  text: '',
  hasTimestamps: true,
  segments: [{ start: 0, end: 90.4, text: 'Mira hier. Geheimes Wort', speakerId: 'speaker_0' }],
};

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
    keepAudio: step('keepAudio', true),
    transcribe: step('transcribe', heard),
    nameVoices: step('nameVoices', { speaker_0: 'Mira' }),
    analyse: step('analyse', {
      title: 'Haushalt',
      summary: 'S',
      topics: [],
      decisions: [],
      tasks: [{ text: 'T', person: 'Mira', unsure: true, at: 3 }],
    }),
    deleteUpload: step('deleteUpload', undefined),
    deleteAudio: step('deleteAudio', undefined),
    saveAudio: step('saveAudio', true),
    saveTranscript: step('saveTranscript', true),
    saveVoices: step('saveVoices', true),
    finish: step('finish', true),
    fail: step('fail', true),
    release: step('release', true),
    renew: step('renew', true),
    notify: step('notify', undefined),
  };
});
const run = (r = row()) => processMeeting(r, deps as unknown as Deps);

describe('processMeeting', () => {
  it('keeps the audio, transcribes, names, analyses and then says so', async () => {
    await run();
    expect(steps).toEqual([
      'keepAudio',
      'saveAudio',
      'deleteUpload',
      'transcribe',
      'saveTranscript',
      'nameVoices',
      'saveVoices',
      'analyse',
      'finish',
      'notify',
    ]);
    expect(deps.transcribe).toHaveBeenCalledWith('m1', 'u1');
    expect(deps.saveTranscript).toHaveBeenCalledWith('m1', voices, stored, 90);
    expect(deps.nameVoices).toHaveBeenCalledWith('[speaker_0] Mira hier. Geheimes Wort');
    const named = [{ ...stored[0], speaker: 'Mira' }];
    expect(deps.saveVoices).toHaveBeenCalledWith('m1', [{ ...voices[0], name: 'Mira' }], named);
    expect(deps.analyse).toHaveBeenCalledWith(named);
    expect(deps.finish.mock.calls[0]?.[2].tasks).toMatchObject([
      { voice: 'speaker_0', person: 'Mira', unsure: true, at: 3 },
    ]);
    expect(deps.notify).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }), 'ready');
  });

  it('does not believe a name nobody said', async () => {
    deps.nameVoices.mockResolvedValue({ speaker_0: 'Jonas' });
    await run();
    expect(deps.saveVoices.mock.calls[0]?.[1]).toEqual(voices);
  });

  it('goes on without names when they cannot be found', async () => {
    deps.nameVoices.mockRejectedValue(new Error('down'));
    await run();
    expect(deps.analyse).toHaveBeenCalledWith(stored);
  });

  it('never pays twice for a step that is done', async () => {
    await run(row(transcribed));
    expect(steps).toEqual(['nameVoices', 'saveVoices', 'analyse', 'finish', 'notify']);
    steps = [];
    await run(row({ ...transcribed, voices_named: true }));
    expect(steps).toEqual(['analyse', 'finish', 'notify']);
    steps = [];
    await run(row({ upload_id: null }));
    expect(steps[0]).toBe('transcribe');
  });

  it('keeps the audio through failed tries and after the last', async () => {
    deps.transcribe.mockRejectedValue(new Error('provider down'));
    await run(row({ upload_id: null }));
    expect(steps).toEqual(['release']);
    steps = [];
    await run(row({ upload_id: null, attempts: MAX_ATTEMPTS }));
    expect(steps).toEqual(['fail', 'notify']);
    expect(deps.fail).toHaveBeenCalledWith(
      'm1',
      'transcription',
      'Die Transkription hat nicht geklappt.'
    );
    expect(deps.notify).toHaveBeenCalledWith(expect.anything(), 'failed');
  });

  it('deletes an upload it could not turn into audio after the last try', async () => {
    deps.keepAudio.mockRejectedValue(new Error('unreadable'));
    await run();
    expect(steps).toEqual(['release']);
    steps = [];
    await run(row({ attempts: MAX_ATTEMPTS }));
    expect(steps).toEqual(['fail', 'deleteUpload', 'notify']);
  });

  it('fails the analysis on its own after the last try', async () => {
    deps.analyse.mockRejectedValue(new Error('provider down'));
    const again = row({ ...transcribed, voices_named: true });
    await run(again);
    expect(steps).toEqual(['release']);
    await run({ ...again, attempts: MAX_ATTEMPTS });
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
    expect(deps.analyse).not.toHaveBeenCalled();
  });

  it('ends at once when the upload or the audio is gone', async () => {
    deps.keepAudio.mockResolvedValue(false);
    await run();
    deps.transcribe.mockResolvedValue(null);
    await run(row({ upload_id: null }));
    expect(deps.fail).toHaveBeenCalledTimes(2);
    expect(deps.release).not.toHaveBeenCalled();
  });

  it('leaves no audio behind when the meeting was deleted meanwhile, and tells nobody', async () => {
    deps.saveAudio = step('saveAudio', false);
    await run();
    expect(steps).toEqual(['keepAudio', 'saveAudio', 'deleteUpload', 'deleteAudio']);
    deps.finish.mockResolvedValue(false);
    await run(row({ ...transcribed, voices_named: true }));
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it('writes nothing that was said into the logs', async () => {
    deps.analyse.mockRejectedValue(new Error('provider down'));
    deps.nameVoices.mockRejectedValue(new Error('down'));
    await run();
    await run(row({ attempts: MAX_ATTEMPTS }));
    const logged = JSON.stringify([
      ...Object.values(log).flatMap((fn) => fn.mock.calls),
      ...reported.mock.calls.map(([error, context]) => [String(error), context]),
    ]);
    expect(logged).not.toContain('Geheimes');
  });
});
