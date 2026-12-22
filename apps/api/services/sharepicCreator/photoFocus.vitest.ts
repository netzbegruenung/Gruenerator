import { type SharepicPhotoFocus, type SharepicSpec } from '@gruenerator/contracts';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

const detect = vi.hoisted(() => vi.fn());
vi.mock('../videoAi/faces/yunet.js', () => ({ loadYunet: async () => ({ detect }) }));

import { BACKGROUND_VARIANTS } from './draftSchemas.js';
import { mainFaces, textOffFaces, withoutPhotoFocus, withPhotoFocus } from './photoFocus.js';

const photo = (width: number, height: number, orientation?: number) => {
  const image = sharp({ create: { width, height, channels: 3, background: '#888888' } }).jpeg();
  return (orientation ? image.withMetadata({ orientation }) : image).toBuffer();
};

type Slide = SharepicSpec['slides'][number];
const slide = (over: Partial<Slide> = {}): Slide => ({
  background: { kind: 'foto', filename: 'upload:1', textSeite: 'unten' },
  position: 'unten',
  align: 'links',
  logo: true,
  items: [{ type: 'headline', lines: ['Mehr Busse', 'für alle'] }],
  ...over,
});
const deck = (...slides: Slide[]): SharepicSpec => ({ locale: 'de-DE', slides });
const focus = (y: number, h = 0.2, x = 0.4, w = 0.2): SharepicPhotoFocus => ({
  foto: 'upload:1',
  aspekt: 0.8,
  gesicht: { x, y, w, h },
});
const onPhoto = (fokus: SharepicPhotoFocus, textSeite: 'unten' | 'oben' = 'unten') =>
  slide({ background: { kind: 'foto', filename: 'upload:1', fokus, textSeite } });

describe('mainFaces', () => {
  it('leaves out passers-by and pads the box inside the picture', () => {
    const box = mainFaces(
      [
        { x: 100, y: 10, w: 100, h: 100 },
        { x: 900, y: 500, w: 20, h: 20 },
      ],
      1000,
      1000
    )!;
    expect(box.y).toBe(0);
    expect(box.x).toBeCloseTo(0.085);
    expect(box.x + box.w).toBeCloseTo(0.215);
  });

  it('is null without a face', () => {
    expect(mainFaces([], 10, 10)).toBeNull();
  });
});

describe('withPhotoFocus', () => {
  it('measures a photo the way it is shown, turned by its EXIF flag', async () => {
    detect.mockResolvedValue([]);
    const spec = await withPhotoFocus(deck(slide()), null, [], async () => photo(400, 200, 6));
    expect(spec.slides[0]!.background).toMatchObject({ fokus: { foto: 'upload:1', aspekt: 0.5 } });
  });

  it('leaves the photos a revision already shows as they were', async () => {
    const load = vi.fn();
    const kept = deck(onPhoto(focus(0.1)));
    const revised = await withPhotoFocus(withoutPhotoFocus(kept), kept, [], load);
    expect(JSON.stringify(revised.slides[0]!.background)).toBe(
      JSON.stringify((await withPhotoFocus(kept, kept, [], load)).slides[0]!.background)
    );
    expect(revised.slides[0]!.background).toMatchObject({ fokus: focus(0.1) });
    expect((await withPhotoFocus(deck(slide()), deck(slide()), [], load)).slides).toEqual([
      slide(),
    ]);
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the draft when a photo cannot be read', async () => {
    const spec = await withPhotoFocus(deck(slide()), null, [], async () => {
      throw new Error('gone');
    });
    expect(spec.slides).toEqual([slide()]);
  });
});

describe('textOffFaces', () => {
  const after = (s: Slide) => textOffFaces(deck(s)).slides[0]!;

  it('leaves a face clear of the text alone', () => {
    const s = onPhoto(focus(0.1));
    expect(after(s)).toEqual(s);
  });

  it('moves the text to the free side', () => {
    expect(after(onPhoto(focus(0.7)))).toMatchObject({
      position: 'oben',
      background: { kind: 'foto', textSeite: 'oben' },
    });
  });

  it('sets the text beside a photo the face fills', () => {
    expect(after(onPhoto(focus(0.2, 0.6)))).toMatchObject({
      background: { kind: 'foto-oben', filename: 'upload:1', panelColor: 'tanne' },
    });
  });
});

it('never offers the model the focus', () => {
  expect(JSON.stringify(BACKGROUND_VARIANTS)).not.toContain('fokus');
});
