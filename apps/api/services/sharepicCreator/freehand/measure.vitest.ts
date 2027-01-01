import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { hiddenTexts, measureSlide } from './measure.js';

import type { CanvasRenderText } from '@gruenerator/contracts';

const SIZE = 1080;
const ground = (color: string) =>
  sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: color } });

const text = (over: Partial<CanvasRenderText> = {}): CanvasRenderText => ({
  text: 'Frohe Weihnachten',
  color: [255, 255, 255],
  alpha: 1,
  size: 50,
  block: 0,
  boxes: [{ x: 100, y: 100, w: 400, h: 60 }],
  ...over,
});

/** The slide with ink drawn where `inks` say. */
const drawn = (inks: { left: number; top: number; width: number }[]) =>
  ground('#005538')
    .composite(
      inks.map(({ left, top, width }) => ({
        input: { create: { width, height: 30, channels: 3 as const, background: '#ffffff' } },
        left,
        top,
      }))
    )
    .png()
    .toBuffer();

describe('hiddenTexts', () => {
  it('passes a text drawn along its whole line', async () => {
    const [image, bare] = await Promise.all([
      drawn([{ left: 105, top: 115, width: 390 }]),
      drawn([]),
    ]);
    expect(await hiddenTexts([text()], image, bare)).toEqual([]);
  });

  it('names a covered text, a line cut off at its end and a lost last line', async () => {
    const bare = await drawn([]);
    expect(await hiddenTexts([text()], bare, bare)).toEqual(['Frohe Weihnachten']);
    const cut = await drawn([{ left: 105, top: 115, width: 200 }]);
    expect(await hiddenTexts([text()], cut, bare)).toHaveLength(1);
    const lines = text({
      boxes: [
        { x: 100, y: 100, w: 400, h: 60 },
        { x: 100, y: 160, w: 400, h: 60 },
      ],
    });
    const first = await drawn([{ left: 105, top: 115, width: 390 }]);
    expect(await hiddenTexts([lines], first, bare)).toHaveLength(1);
  });
});

describe('measureSlide contrast', () => {
  it('counts how opaque the letters are', async () => {
    const bare = await ground('#005538').png().toBuffer();
    expect(await measureSlide([text()], bare, SIZE)).toEqual([]);
    expect((await measureSlide([text({ alpha: 0.3 })], bare, SIZE)).join()).toContain('Kontrast');
  });
});
