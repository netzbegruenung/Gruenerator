/**
 * Voxtral's two request-shape rules, pinned at the boundary that sends them.
 *
 * Found 2026-07-31 by running a 45-minute recording through the protokoll path:
 * the request came back HTTP 422, the chain then handed the file to the
 * fallback provider, which gave up after five minutes, and `identifySpeakers` got no
 * `[speaker_N]` marker at all. Speaker identification was simply dead.
 *
 * The service is a default-exported singleton whose methods call the network,
 * so the rules are exercised through a stubbed Mistral client: what matters is
 * the payload that leaves the process.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('../../../utils/logger.js', () => ({ createLogger: () => log }));

const complete = vi.fn().mockResolvedValue({ text: 'ok', segments: [] });
const stream = vi.fn().mockResolvedValue((async function* () {})());

vi.mock('../../ai/mistralClient.js', () => ({
  default: { audio: { transcriptions: { complete, stream } } },
}));

const { buildContextBias } = await import('../../transcription/transcriptionBias.js');

const { default: mistralVoiceService } = await import('../mistralVoiceService.js');

/** The payload handed to the Mistral SDK on the last call. */
function lastPayload(): Record<string, unknown> {
  return complete.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  complete.mockClear();
  stream.mockClear();
});

describe('diarization implies segment timestamps', () => {
  it('sets the granularity even when the caller asked for no timestamps', async () => {
    // The exact combination that produced the 422: the routers treat `diarize`
    // and `timestamps` as independent flags.
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      language: 'de',
      diarize: true,
    });

    expect(lastPayload().timestampGranularities).toEqual(['segment']);
    expect(lastPayload().diarize).toBe(true);
  });

  it('never sends diarize with an empty granularity list', async () => {
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      diarize: true,
      timestamp_granularities: [],
    });

    // `got []` is literally what the API complained about.
    expect(lastPayload().timestampGranularities).toEqual(['segment']);
  });

  it('leaves granularity alone when diarization is off', async () => {
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', { language: 'de' });

    expect(lastPayload().timestampGranularities).toBeUndefined();
    expect(lastPayload().diarize).toBeUndefined();
  });
});

describe('caller-supplied context bias is normalized', () => {
  it('splits a phrase the caller passed in', async () => {
    // Normalizing only inside buildContextBias would leave this path able to
    // trigger the HTTP 400 on its own.
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      contextBias: ['Die Linke', 'Leonore Gewessler'],
    });

    expect(lastPayload().contextBias).toEqual(['Die', 'Linke', 'Leonore', 'Gewessler']);
  });

  it('omits the field entirely when nothing survives normalization', async () => {
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      contextBias: ['   ', ','],
    });

    // An empty array is not the same as "no bias" to a strict validator.
    expect(lastPayload().contextBias).toBeUndefined();
  });
});

describe('locale vocabulary is the default bias (#4081)', () => {
  it('applies the AT list when the caller sent none', async () => {
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      locale: 'de-AT',
    });

    expect(lastPayload().contextBias).toEqual(buildContextBias('de-AT'));
    expect(lastPayload().contextBias).toContain('Jänner');
  });

  it('lets a caller-supplied bias replace the locale list', async () => {
    await mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {
      locale: 'de-AT',
      contextBias: ['Gewessler'],
    });

    expect(lastPayload().contextBias).toEqual(['Gewessler']);
  });

  it('applies to the streaming entry point too', async () => {
    for await (const _ of mistralVoiceService.transcribeFromBufferStream(
      Buffer.from('x'),
      'a.mp3',
      { language: 'de', locale: 'de-AT' }
    )) {
      // drain
    }

    const payload = stream.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(payload.contextBias).toEqual(buildContextBias('de-AT'));
  });

  it('reads the streamed text from the SDK event envelope', async () => {
    // Shape recorded live against the Mistral API (SDK 2.7.0 and 3.4.0).
    stream.mockResolvedValueOnce(
      (async function* () {
        yield {
          event: 'transcription.text.delta',
          data: { type: 'transcription.text.delta', text: 'Hallo ' },
        };
        yield {
          event: 'transcription.text.delta',
          data: { type: 'transcription.text.delta', text: 'Welt' },
        };
        yield { event: 'transcription.done', data: { type: 'transcription.done', text: '' } };
      })()
    );

    const events = [];
    for await (const event of mistralVoiceService.transcribeFromBufferStream(
      Buffer.from('x'),
      'a.mp3'
    )) {
      events.push(event);
    }

    expect(events).toEqual([
      { type: 'text.delta', text: 'Hallo ' },
      { type: 'text.delta', text: 'Welt' },
      { type: 'done', text: 'Hallo Welt' },
    ]);
  });
});

describe('a failed transcription in the log', () => {
  const failWith = async (statusCode: number) => {
    const body = 'Geheimes Wort';
    complete.mockRejectedValueOnce(Object.assign(new Error('failed'), { statusCode, body }));
    log.error.mockClear();
    await expect(
      mistralVoiceService.transcribeFromBuffer(Buffer.from('x'), 'a.mp3', {})
    ).rejects.toThrow('failed');
    return JSON.stringify(log.error.mock.calls);
  };

  it('carries the refusal of the provider, never the body of a successful answer', async () => {
    expect(await failWith(422)).toContain('Geheimes');
    expect(await failWith(200)).not.toContain('Geheimes');
  });
});
