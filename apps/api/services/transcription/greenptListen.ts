/**
 * GreenPT speech-to-text (`/v1/listen`, Deepgram-compatible).
 *
 * One module for both callers — the subtitler wants word timestamps, the voice
 * router wants speaker-attributed segments, but the request is the same and a
 * second copy of the query string is a second place for the parameter decisions
 * below to rot.
 */

import { createLogger } from '../../utils/logger.js';

import { convertGermanNumberWords, germanNumberWordToDigits } from './germanNumberWords.js';
import { mimeTypeFromFilename } from './mimeTypes.js';

const log = createLogger('greenpt-transcription');

export const GREENPT_LISTEN_URL = 'https://api.greenpt.ai/v1/listen';

/**
 * `green-s-pro` is the only model with automatic language detection, and
 * `language=multi` measurably beats `language=de` on German broadcast audio —
 * the monolingual variant silently dropped ~30 words from the same clip.
 * Costs €0.28/h instead of €0.23/h; the missing words are worth the 5 cents.
 *
 * `smart_format` stays OFF: documented as English-only and unsupported on
 * green-s-pro, and switching it on for German corrupts numerals and
 * capitalisation. See germanNumberWords.ts for the measurements and the
 * conversion that replaces it.
 */
export const GREENPT_STT_MODEL = 'green-s-pro';

export interface GreenptWord {
  word: string;
  start: number;
  end: number;
  /** Diarization label as an index; absent when diarization was not requested. */
  speaker: number | null;
  /** 0–1, as delivered. */
  confidence: number | null;
}

export interface GreenptListenResult {
  text: string;
  words: GreenptWord[];
}

interface RawWord {
  word?: unknown;
  punctuated_word?: unknown;
  start?: unknown;
  end?: unknown;
  speaker?: unknown;
  confidence?: unknown;
}

interface RawResponse {
  results?: {
    channels?: Array<{ alternatives?: Array<{ transcript?: unknown; words?: unknown }> }>;
  };
}

export interface GreenptSegment {
  start: number;
  end: number;
  text: string;
  /** null when diarization was not requested. */
  speaker: number | null;
}

/**
 * GreenPT answers with a flat word list; the voice layer wants segments.
 *
 * A segment breaks on a speaker change (so `[speaker_N]` markers can be
 * attached, which is what `identifySpeakers` keys off) or at a sentence end,
 * whichever comes first — the latter keeps segments usable when diarization is
 * off and there are no speaker changes to break on.
 */
export function groupGreenptWords(words: readonly GreenptWord[]): GreenptSegment[] {
  const segments: GreenptSegment[] = [];
  let current: { start: number; end: number; tokens: string[]; speaker: number | null } | null =
    null;

  for (const word of words) {
    if (current !== null && current.speaker !== word.speaker) {
      segments.push({
        start: current.start,
        end: current.end,
        text: current.tokens.join(' '),
        speaker: current.speaker,
      });
      current = null;
    }

    if (current === null) {
      current = { start: word.start, end: word.end, tokens: [], speaker: word.speaker };
    }

    current.tokens.push(word.word);
    current.end = word.end;

    if (/[.!?]$/.test(word.word)) {
      segments.push({
        start: current.start,
        end: current.end,
        text: current.tokens.join(' '),
        speaker: current.speaker,
      });
      current = null;
    }
  }

  if (current !== null) {
    segments.push({
      start: current.start,
      end: current.end,
      text: current.tokens.join(' '),
      speaker: current.speaker,
    });
  }

  return segments;
}

export interface GreenptListenOptions {
  /** Speaker diarization. Free, and v2 is the current generally available model. */
  diarize?: boolean;
  /**
   * Names and terms to spell right, one `keyterm` parameter each. Measured
   * 10.11.2026: "Drüge" became "Dröge" with the name as keyterm; the similar
   * `keywords` parameter is refused with 400.
   */
  keyterms?: readonly string[];
}

/**
 * Throws rather than degrading: a shape change upstream must surface as a
 * failed request the chain can fail over, not as an empty transcript that
 * looks like silent audio.
 */
export async function listenWithGreenpt(
  audio: Buffer,
  filename: string,
  options: GreenptListenOptions = {}
): Promise<GreenptListenResult> {
  // process.env at call time, so tests that unset the key take effect against
  // the import-time-cached `env` module.
  const apiKey = process.env.GREENPT_API_KEY;
  if (!apiKey) {
    throw new Error('GREENPT_API_KEY is not configured');
  }

  // `filler_words` must stay ON for German, although we do not want fillers.
  // GreenPT filters English fillers by default, and the German preposition
  // "um" is spelled like one. Without the flag, every "um" vanished.
  // Measured 10.11.2026:
  //   - synthetic speech: 4 of 4 dropped ("Es geht die Umwelt").
  //   - real speech: "…erschlossen, um den Hunger nach Gas…" lost its "um".
  // The price: a spoken "ähm" can now come back as "um" (one suspected case in
  // a 24 s clip). A missing "um" breaks the sentence; a stray one only stutters.
  const query = new URLSearchParams({
    model: GREENPT_STT_MODEL,
    language: 'multi',
    punctuate: 'true',
    smart_format: 'false',
    filler_words: 'true',
  });
  if (options.diarize === true) {
    query.set('diarize_model', 'v2');
  }
  for (const term of options.keyterms ?? []) {
    if (term.trim()) query.append('keyterm', term.trim());
  }

  const response = await fetch(`${GREENPT_LISTEN_URL}?${query.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': mimeTypeFromFilename(filename),
    },
    body: new Uint8Array(audio),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GreenPT transcription failed (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as RawResponse;
  const alternative = data.results?.channels?.[0]?.alternatives?.[0];
  if (alternative === undefined || typeof alternative.transcript !== 'string') {
    throw new Error('GreenPT returned no transcript alternative');
  }

  // The one assertion in this function, at the actual type boundary: JSON we
  // did not produce. It claims no more than "an array" — every field of
  // RawWord is `unknown` and is narrowed individually below.
  const rawWords: readonly RawWord[] = Array.isArray(alternative.words)
    ? (alternative.words as RawWord[])
    : [];

  const words: GreenptWord[] = [];
  for (const raw of rawWords) {
    // punctuated_word is what the transcript string is built from; the bare
    // `word` is lowercased and unpunctuated and would not align with it.
    const token = typeof raw.punctuated_word === 'string' ? raw.punctuated_word : raw.word;
    const start = typeof raw.start === 'number' && Number.isFinite(raw.start) ? raw.start : null;
    const end = typeof raw.end === 'number' && Number.isFinite(raw.end) ? raw.end : null;
    if (typeof token !== 'string' || start === null || end === null) {
      continue;
    }
    words.push({
      word: germanNumberWordToDigits(token) ?? token,
      start,
      end,
      speaker: typeof raw.speaker === 'number' ? raw.speaker : null,
      confidence: typeof raw.confidence === 'number' ? raw.confidence : null,
    });
  }

  log.debug(
    `GreenPT transcription completed: ${alternative.transcript.length} chars, ${words.length} words`
  );

  return {
    // Same conversion, same tokens: transcript and word array must stay aligned
    // or the subtitle position mapping falls back to a word join.
    text: convertGermanNumberWords(alternative.transcript),
    words,
  };
}
