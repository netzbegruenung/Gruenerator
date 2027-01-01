import { type VideoAiCaptionFix } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { captionText, correctCaption, doubtfulWords } from '../captionMatch.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

function unitOf(sentence: string): TranscriptUnit {
  const words = sentence.split(' ').map((word, i) => ({ word, start: i, end: i + 0.5 }));
  return {
    id: 'c1.s1',
    clipId: 'c1',
    text: sentence,
    start: 0,
    end: words.length,
    words,
    pauseAfter: null,
  };
}

const bornheim = unitOf('Wir sind in Alf Dawn Bornheim, sagt er.');

function correct(
  unit: TranscriptUnit,
  from: string,
  to: string,
  fixes: VideoAiCaptionFix[] = []
): VideoAiCaptionFix[] {
  const result = correctCaption(unit, fixes, from, to);
  if (!result.ok) throw new Error(result.error);
  return result.fixes;
}

const fix = (start: number, text: string) => ({ unitId: 'c1.s1', start, text });

describe('correctCaption', () => {
  it('replaces one word and keeps its punctuation', () => {
    expect(correct(bornheim, 'bornheim', 'Bonn')).toEqual([fix(5, 'Bonn,')]);
  });

  it('changes only the words that differ', () => {
    expect(correct(bornheim, 'in Alf Dawn Bornheim', 'in Alfter und Bornheim')).toEqual([
      fix(3, 'Alfter'),
      fix(4, 'und'),
    ]);
  });

  it('hides the word that disappears (2 to 1)', () => {
    expect(correct(bornheim, 'Alf Dawn', 'Alfter')).toEqual([fix(3, 'Alfter'), fix(4, '')]);
  });

  it('puts an extra word on its neighbour (1 to 2)', () => {
    expect(correct(bornheim, 'Dawn', 'ter und')).toEqual([fix(4, 'ter und')]);
  });

  it('spreads 3 words over 2', () => {
    expect(correct(bornheim, 'Alf Dawn', 'Alfter und bei')).toEqual([
      fix(3, 'Alfter'),
      fix(4, 'und bei'),
    ]);
  });

  it('takes the whole sentence with one change', () => {
    expect(
      correct(
        bornheim,
        'Wir sind in Alf Dawn Bornheim, sagt er.',
        'Wir waren in Alf Dawn Bornheim, sagt er.'
      )
    ).toEqual([fix(1, 'waren')]);
  });

  it('inserts a word without a counterpart onto the word before', () => {
    expect(correct(bornheim, 'Wir sind', 'Wir sind heute')).toEqual([fix(1, 'sind heute')]);
  });

  it('matches across punctuation, case and word boundaries', () => {
    expect(correct(bornheim, 'alf-dawn', 'Alfter')).toEqual([fix(3, 'Alfter'), fix(4, '')]);
  });

  it('corrects a correction and drops the fix that restores the original', () => {
    const first = correct(bornheim, 'Alf Dawn', 'Alfter');
    expect(captionText(bornheim, first)).toBe('Wir sind in Alfter Bornheim, sagt er.');
    expect(correct(bornheim, 'Alfter', 'Alfdorf', first)).toEqual([fix(4, ''), fix(3, 'Alfdorf')]);
    expect(correct(bornheim, 'Alfter', 'Alf Dawn', first)).toEqual([
      fix(4, ''),
      fix(3, 'Alf Dawn'),
    ]);
    const changed = correct(bornheim, 'sind', 'waren');
    expect(correct(bornheim, 'waren', 'sind', changed)).toEqual([]);
  });

  it('matches inside a fix that holds two words', () => {
    const first = correct(bornheim, 'Dawn', 'ter und');
    expect(correct(bornheim, 'und', 'bei', first)).toEqual([fix(4, 'ter bei')]);
  });

  it('does not see the words the cut drops as stutter', () => {
    const stutter = unitOf('seit drei Jahren seit drei Jahren hier');
    expect(captionText(stutter, [])).toBe('seit drei Jahren hier');
    expect(correct(stutter, 'drei', 'vier')).toEqual([fix(4, 'vier')]);
  });

  it('spreads a long wording over neighbours and refuses what cannot fit', () => {
    const long = 'Donaudampfschifffahrtsgesellschaft Rhein-Sieg-Verkehrsverbund';
    expect(correct(bornheim, 'Alf Dawn', long).map((f) => f.text)).toEqual([
      'Donaudampfschifffahrtsgesellschaft',
      'Rhein-Sieg-Verkehrsverbund',
    ]);
    expect(correctCaption(bornheim, [], 'Dawn', 'x'.repeat(41))).toEqual({
      ok: false,
      error: expect.stringContaining('zu lang'),
    });
  });

  it('says in German what it cannot find or place', () => {
    expect(correctCaption(bornheim, [], 'Köln', 'Bonn')).toEqual({
      ok: false,
      error: '„Köln“ steht so nicht im Untertitel „Wir sind in Alf Dawn Bornheim, sagt er.“.',
    });
    expect(correctCaption(unitOf('na und na klar'), [], 'na', 'nee')).toEqual({
      ok: false,
      error: expect.stringContaining('mehrmals'),
    });
  });
});

describe('doubtfulWords', () => {
  const words = [
    ['Der', 0.4],
    ['Reisekreis', 0.83],
    ['Frau', 0.59],
    ['bekommen', 0.79],
    ['Weihnachten.', 0.99],
  ].map(([word, confidence], i) => ({
    word: String(word),
    confidence: Number(confidence),
    start: i,
    end: i + 0.5,
  }));
  const unit = {
    id: 'c1.s1',
    clipId: 'c1',
    text: '',
    start: 0,
    end: 5,
    words,
    pauseAfter: null,
  };

  it('names the words the transcription guessed, not verbs or short ones', () => {
    expect(doubtfulWords(unit, [])).toEqual([1, 2]);
  });

  it('is content once a word was corrected, and with clips that carry no confidence', () => {
    const fixes = [{ unitId: 'c1.s1', start: 1, text: 'Rhein-Sieg-Kreis' }];
    expect(doubtfulWords(unit, fixes)).toEqual([2]);
    const old = { ...unit, words: words.map(({ confidence: _c, ...w }) => w) };
    expect(doubtfulWords(old, [])).toEqual([]);
  });

  it('marks only the occurrence it was unsure of', () => {
    const twice = {
      ...unit,
      words: [words[0], { ...words[1], confidence: 0.95 }, words[3], words[1]],
    };
    expect(doubtfulWords(twice, [])).toEqual([3]);
  });

  it('counts along when a fix shows several words or none', () => {
    const fix = (text: string) => [{ unitId: 'c1.s1', start: 0, text }];
    expect(doubtfulWords(unit, fix('In dem'))).toEqual([2, 3]);
    // "Der" hidden: everything moves up one, and "Reisekreis" now opens the sentence.
    expect(doubtfulWords(unit, fix(''))).toEqual([1]);
  });

  it('is not stricter with the first word just because it is capitalised', () => {
    const deshalb = { word: 'Deshalb', confidence: 0.8, start: 0, end: 0.5 };
    expect(doubtfulWords({ ...unit, words: [deshalb, words[4]] }, [])).toEqual([]);
  });
});
