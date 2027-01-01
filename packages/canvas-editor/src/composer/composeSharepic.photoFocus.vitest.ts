import { type SharepicPhotoFocus, type SharepicSpec } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { composeSharepic } from './composeSharepic';
import { type ComposedSlide } from './composeTypes';

const W = 1080;
const H = 1350;

/** Where the editor draws the whole photo: around a window of the canvas' aspect. */
function photoRect(slide: ComposedSlide, aspect: number) {
  const { x, y } = slide.imageOffset!;
  const width = W * slide.imageScale!;
  const height = H * slide.imageScale!;
  return aspect > W / H
    ? { x: x - (height * aspect - width) / 2, y, width: height * aspect, height }
    : { x, y: y - (width / aspect - height) / 2, width, height: width / aspect };
}

type Background = SharepicSpec['slides'][number]['background'];
const compose = (background: Background, position: 'oben' | 'unten' = 'unten') =>
  composeSharepic(
    {
      locale: 'de-DE',
      slides: [
        {
          background,
          position,
          align: 'links',
          logo: false,
          items: [{ type: 'headline', lines: ['Mehr Busse', 'für alle'] }],
        },
      ],
    },
    { photoSrc: (name) => name }
  ).slides[0]!;

const fokus = (over: Partial<SharepicPhotoFocus> = {}): SharepicPhotoFocus => ({
  foto: 'upload:1',
  aspekt: 1.5,
  gesicht: { x: 0.8, y: 0.2, w: 0.1, h: 0.2 },
  ...over,
});

describe('a photo placed by its focus', () => {
  it.each(['foto-oben', 'foto-unten'] as const)(
    'fits a landscape photo to the strip of %s, with the face in it',
    (kind) => {
      const slide = compose({
        kind,
        filename: 'upload:1',
        fokus: fokus(),
        panelColor: 'tanne',
      });
      const panel = slide.shapeInstances.find((s) => s.id === 'sc-panel')!;
      const strip =
        kind === 'foto-oben'
          ? { from: 0, to: panel.y - panel.height / 2 }
          : { from: panel.y + panel.height / 2, to: H };
      const photo = photoRect(slide, 1.5);
      expect(photo.x).toBeLessThanOrEqual(0);
      expect(photo.x + photo.width).toBeGreaterThanOrEqual(W);
      expect(photo.y).toBeLessThanOrEqual(strip.from);
      expect(photo.y + photo.height).toBeGreaterThanOrEqual(strip.to);
      // Fitted to the strip, not to the whole canvas.
      expect(photo.height).toBeLessThan(H * 0.8);
      expect(photo.x + 0.8 * photo.width).toBeGreaterThanOrEqual(0);
      expect(photo.x + 0.9 * photo.width).toBeLessThanOrEqual(W);
    }
  );

  it('moves a full photo so that the face stays in the picture', () => {
    const slide = compose({
      kind: 'foto',
      filename: 'upload:1',
      fokus: fokus(),
      textSeite: 'unten',
    });
    const photo = photoRect(slide, 1.5);
    expect(photo.x + 0.9 * photo.width).toBeLessThanOrEqual(W);
    expect(photo.x + photo.width).toBeGreaterThanOrEqual(W);
  });

  it('leaves faces undyed in the Austrian strip', () => {
    const tinted = (gesicht: boolean) =>
      composeSharepic(
        {
          locale: 'de-AT',
          slides: [
            {
              background: {
                kind: 'foto-oben',
                filename: 'upload:1',
                panelColor: 'dunkelgruen',
                fokus: gesicht ? fokus() : { foto: 'upload:1', aspekt: 1.5 },
              },
              position: 'unten',
              align: 'links',
              logo: false,
              items: [{ type: 'headline', lines: ['Mehr Busse'] }],
            },
          ],
        },
        { photoSrc: (name) => name }
      ).slides[0]!.shapeInstances.some((s) => s.id === 'sc-tint');
    expect(tinted(true)).toBe(false);
    expect(tinted(false)).toBe(true);
  });

  it('ignores the focus of another photo', () => {
    const slide = compose({
      kind: 'foto',
      filename: 'upload:2',
      fokus: fokus(),
      textSeite: 'unten',
    });
    expect(slide.imageOffset).toBeUndefined();
  });
});
