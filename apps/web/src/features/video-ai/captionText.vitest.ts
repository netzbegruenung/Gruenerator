import { describe, expect, it } from 'vitest';

import { captionSentences, changedSentences } from './captionText';

const word = (text: string, unitId?: string) => ({
  text,
  outStart: 0,
  outEnd: 1,
  segmentIndex: 0,
  ...(unitId ? { unitId } : {}),
});

describe('captionSentences', () => {
  it('joins the shown words of a sentence with single spaces, in cut order', () => {
    expect(
      captionSentences([
        word('Der', 'c1.s5'),
        word('', 'c1.s5'),
        word('Radweg', 'c1.s5'),
        word('Los!', 'c1.s2'),
        word('', 'c1.s3'),
      ])
    ).toEqual([
      { unitId: 'c1.s5', text: 'Der Radweg' },
      { unitId: 'c1.s2', text: 'Los!' },
    ]);
  });

  it('is empty when an older server sends no unitId', () => {
    expect(captionSentences([word('Der'), word('Radweg')])).toEqual([]);
  });
});

describe('changedSentences', () => {
  it('ignores drafts that only differ in white space or belong to a removed sentence', () => {
    const sentences = [
      { unitId: 'c1.s1', text: 'In Alfta.' },
      { unitId: 'c1.s2', text: 'Los geht es.' },
    ];
    const drafts = new Map([
      ['c1.s1', 'In  Alfter. '],
      ['c1.s2', ' Los  geht es.'],
      ['c1.s9', 'weg'],
    ]);
    expect(changedSentences(sentences, drafts)).toEqual([
      { unitId: 'c1.s1', from: 'In Alfta.', to: 'In Alfter.' },
    ]);
  });
});
