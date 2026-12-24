import { SPEECH_MAX_CHUNK_CHARS } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { joinForMeteredSpeech } from './speechPieces';

describe('joinForMeteredSpeech', () => {
  it('reads a normal answer in one request', () => {
    expect(joinForMeteredSpeech(['Eins.', 'Zwei.', 'Drei.'])).toEqual(['Eins. Zwei. Drei.']);
  });

  it('keeps every request within what the server takes and loses no sentence', () => {
    const sentences = Array.from({ length: 300 }, (_, i) => `Satz ${i} ${'x'.repeat(80)}.`);
    const pieces = joinForMeteredSpeech(sentences);
    expect(pieces.length).toBeLessThan(6);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(SPEECH_MAX_CHUNK_CHARS);
    expect(pieces.join(' ')).toBe(sentences.join(' '));
  });
});
