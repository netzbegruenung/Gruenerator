import { type SharepicReviewResponse, type SharepicSpec } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));
vi.mock('./toJpegBase64.js', () => ({ toJpegBase64: async () => 'jpeg' }));

import { reviewSharepic } from './review.js';

import type { StructuredValidation } from '../ai/structuredParsing.js';

const spec: SharepicSpec = {
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      items: [
        { type: 'headline', lines: ['Wir fordern endlich', '==sichere==', '==Schulwege=='] },
        { type: 'absatz', text: 'Für alle Kinder in der Stadt.' },
      ],
      logo: false,
    },
  ],
};

type Validate = (
  input: unknown,
  attempt: number,
  attempts: number
) => StructuredValidation<SharepicReviewResponse>;

/** Runs the raw tool input through the check `reviewSharepic` hands to the model call. */
function answerWith(raw: unknown): void {
  aiObject.mockImplementationOnce(async ({ validate }: { validate: Validate }) => {
    const checked = validate(raw, 1, 2);
    return checked.ok ? { ok: true, data: checked.value } : checked;
  });
}

const patchOf = async (op: Record<string, unknown>) => {
  answerWith({ issues: ['Die Headline ist zu lang.'], ok: false, patch: [op] });
  return (await reviewSharepic(spec, 'Post zu Schulwegen', 'img')).patch;
};

describe('reviewSharepic — quoted numbers in the patch (#6872)', () => {
  beforeEach(() => aiObject.mockReset());

  it('keeps the live correction whose slide index is quoted', async () => {
    answerWith({
      issues: ['Die Headline auf Slide 0 ist zu lang für eine kompakte Wirkung.'],
      ok: false,
      patch: [
        {
          lines: ['Wir fordern', '==sichere==', '==Schulwege=='],
          op: 'set_headline',
          slide: '0',
        },
      ],
    });
    const review = await reviewSharepic(spec, 'Post zu Schulwegen', 'img');
    expect(review.patch).toEqual([
      { op: 'set_headline', slide: 0, lines: ['Wir fordern', '==sichere==', '==Schulwege=='] },
    ]);
  });

  it('reads a quoted akzent, alone and in a list', async () => {
    const op = {
      op: 'set_headline',
      slide: 0,
      lines: ['Wir fordern', '==sichere==', '==Schulwege=='],
    };
    expect(await patchOf({ ...op, akzent: '2' })).toEqual([{ ...op, akzent: 2 }]);
    expect(await patchOf({ ...op, akzent: ['1', 2] })).toEqual([{ ...op, akzent: [1, 2] }]);
  });

  it('reads a quoted item', async () => {
    expect(await patchOf({ op: 'remove_item', slide: '0', item: '1' })).toEqual([
      { op: 'remove_item', slide: 0, item: 1 },
    ]);
  });

  it('still checks the index it read', async () => {
    expect(await patchOf({ op: 'remove_item', slide: '3', item: '1' })).toEqual([]);
  });

  it('leaves what is no plain index for validation to reject', async () => {
    for (const slide of ['eins', '', '0,5', '-1']) {
      expect(await patchOf({ op: 'remove_item', slide, item: 1 })).toEqual([]);
    }
  });

  it('leaves a number in the text as text', async () => {
    expect(await patchOf({ op: 'set_text', slide: '0', item: '1', text: '2030' })).toEqual([
      { op: 'set_text', slide: 0, item: 1, text: '2030' },
    ]);
  });
});
