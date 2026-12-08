import { type SharepicSlide } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { validateReview } from './review.js';

const slides: SharepicSlide[] = [
  {
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    items: [
      { type: 'headline', lines: ['Mehr Busse', 'aufs Land'] },
      { type: 'text', text: '((Jede Stunde)) ein Bus, auch am Abend.' },
    ],
    logo: false,
  },
];

function patchAfter(patch: unknown[]) {
  const result = validateReview({ ok: false, issues: ['x'], patch }, [2], slides);
  if (!result.ok) throw new Error(result.error);
  return result.value.patch;
}

describe('validateReview — accepted wording', () => {
  it('drops a text op that removes a hand mark and appends a dash', () => {
    expect(
      patchAfter([{ op: 'set_text', item: 1, text: 'Jede Stunde ein Bus, auch am Abend.-' }])
    ).toEqual([]);
  });

  it('drops a headline op that adds an accent', () => {
    expect(
      patchAfter([{ op: 'set_headline', item: 0, lines: ['Mehr ==Busse==', 'aufs Land'] }])
    ).toEqual([]);
  });

  it('keeps a genuine fix inside a word', () => {
    const op = { op: 'set_text', item: 1, text: '((Jede Stunde)) eine Bahn, auch am Abend.' };
    expect(patchAfter([op])).toHaveLength(1);
  });

  it('keeps a headline that is only re-wrapped', () => {
    const op = { op: 'set_headline', item: 0, lines: ['Mehr', 'Busse aufs', 'Land'] };
    expect(patchAfter([op])).toHaveLength(1);
  });

  it('passes a non-text op untouched', () => {
    expect(patchAfter([{ op: 'set_position', position: 'oben' }])).toHaveLength(1);
  });
});
