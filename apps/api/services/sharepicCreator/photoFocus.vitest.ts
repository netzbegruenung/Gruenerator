import { type SharepicPhotoFocus, type SharepicSpec } from '@gruenerator/contracts';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

const detect = vi.hoisted(() => vi.fn());
vi.mock('../videoAi/faces/yunet.js', () => ({ loadYunet: async () => ({ detect }) }));

import { BACKGROUND_VARIANTS } from './draftSchemas.js';
import {
  mainFaces,
  textOffFaces,
  withoutGreenFaces,
  withoutPhotoFocus,
  withPhotoFocus,
} from './photoFocus.js';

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
    const stock = (fokus?: SharepicPhotoFocus): Slide =>
      slide({
        background: {
          kind: 'foto',
          filename: 'bus.jpg',
          ...(fokus && { fokus: { ...fokus, foto: 'bus.jpg' } }),
          textSeite: 'unten',
        },
      });
    const kept = deck(stock(focus(0.1)));
    const revised = await withPhotoFocus(withoutPhotoFocus(kept), kept, [], load);
    expect(JSON.stringify(revised.slides[0]!.background)).toBe(
      JSON.stringify((await withPhotoFocus(kept, kept, [], load)).slides[0]!.background)
    );
    expect(revised.slides[0]!.background).toMatchObject({
      fokus: { ...focus(0.1), foto: 'bus.jpg' },
    });
    // An own photo from before the measuring keeps its place, too.
    for (const old of [stock(), slide()])
      expect((await withPhotoFocus(deck(old), deck(old), [], load)).slides).toEqual([old]);
    expect(load).not.toHaveBeenCalled();
  });

  it('measures an own photo again: its id may stand for another one now', async () => {
    detect.mockResolvedValue([]);
    const kept = deck(onPhoto(focus(0.1)));
    const spec = await withPhotoFocus(kept, kept, [], async () => photo(400, 200));
    expect(spec.slides[0]!.background).toMatchObject({ fokus: { foto: 'upload:1', aspekt: 2 } });
    expect(spec.slides[0]!.background).not.toHaveProperty('fokus.gesicht');
    // Unreadable, the known box is the best there is.
    const unread = await withPhotoFocus(kept, kept, [], async () => null);
    expect(unread.slides).toEqual(kept.slides);
  });

  it('keeps the draft when a photo cannot be read', async () => {
    const spec = await withPhotoFocus(deck(slide()), null, [], async () => {
      throw new Error('gone');
    });
    expect(spec.slides).toEqual([slide()]);
  });
});

describe('faces stay undyed', () => {
  const FACE = [{ x: 40, y: 40, w: 40, h: 40 }];
  const bild = deck(
    slide({
      background: { kind: 'farbe', color: 'tanne' },
      items: [
        { type: 'headline', lines: ['Mehr Busse'] },
        { type: 'bild', quelle: 'upload:1', ausschnitt: 'kreis', filter: 'gruen' },
      ],
    })
  );
  const filterOf = async (previous: SharepicSpec | null = null) => {
    const spec = await withoutGreenFaces(bild, previous, [], async () => photo(200, 200));
    return spec.slides[0]!.items.find((i) => i.type === 'bild')!.filter;
  };

  it('in a tinted picture on the slide', async () => {
    detect.mockResolvedValue(FACE);
    expect(await filterOf()).toBe('original');
    // The person's draft already showed it so and nobody asked to change it.
    expect(await filterOf(bild)).toBe('gruen');
    detect.mockResolvedValue([]);
    expect(await filterOf()).toBe('gruen');
  });

  it('under a brand colour washed over the whole photo', async () => {
    detect.mockResolvedValue(FACE);
    const washed = deck(
      slide({
        background: {
          kind: 'foto',
          filename: 'upload:1',
          textSeite: 'unten',
          toenung: 'limette',
        },
      })
    );
    const spec = await withPhotoFocus(washed, null, [], async () => photo(200, 200));
    expect(spec.slides[0]!.background).not.toHaveProperty('toenung');
  });

  it('also when a revision washes a photo it already knew', async () => {
    const background = {
      kind: 'foto',
      filename: 'bus.jpg',
      textSeite: 'unten',
      fokus: { ...focus(0.1), foto: 'bus.jpg' },
    } as const;
    const { fokus: _, ...plain } = background;
    const spec = await withPhotoFocus(
      deck(slide({ background: { ...plain, toenung: 'limette' } })),
      deck(slide({ background })),
      [],
      async () => photo(200, 200)
    );
    expect(spec.slides[0]!.background).toEqual(background);
  });
});

describe('textOffFaces', () => {
  const after = (s: Slide) => textOffFaces(deck(s), '').slides[0]!;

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

describe('a text column beside the photo', () => {
  const beside = (fokus: SharepicPhotoFocus) =>
    slide({
      position: 'mitte',
      background: { kind: 'foto', filename: 'upload:1', fokus, textSeite: 'rechts' },
    });

  it('becomes full-width text when no face needs the column', () => {
    const spec = deck(beside({ foto: 'upload:1', aspekt: 1.5 }));
    expect(textOffFaces(spec, 'Bus').slides[0]).toMatchObject({
      position: 'unten',
      background: { textSeite: 'unten' },
    });
  });

  it('stays where the order names it', () => {
    const spec = deck(beside({ foto: 'upload:1', aspekt: 1.5 }));
    expect(textOffFaces(spec, 'Text rechts neben das Windrad')).toEqual(spec);
  });

  it('stays where a tall face leaves room only at its side', () => {
    const spec = deck(beside({ ...focus(0.1, 0.8, 0.1, 0.25), aspekt: 0.8 }));
    expect(textOffFaces(spec, '')).toEqual(spec);
  });
});

it('keeps the photo large above a short quote', () => {
  // A chin just past the middle: too low for a headline block, fine for a quote.
  const items: Slide['items'] = [{ type: 'zitat', text: 'Ein Satz.', name: 'Maxi Mustergrün' }];
  const s = { ...onPhoto({ ...focus(0, 0.68, 0.53, 0.22), aspekt: 2 }), items };
  expect(textOffFaces(deck(s), '').slides[0]).toEqual(s);
});

it('moves line boxes off a face in the middle', () => {
  const boxes = { zeilenboxen: true, position: 'mitte' } as const;
  // Ends just above the middle: clear of bottom text, not of boxes in the middle.
  const near = { ...onPhoto(focus(0.15, 0.32)), ...boxes };
  expect(textOffFaces(deck(near), '').slides[0]).toMatchObject({ position: 'unten' });
  const gj = textOffFaces({ ...deck(near), brand: 'gruene-jugend' }, '');
  expect(gj.slides[0]).toMatchObject({ position: 'unten' });
  const none = { ...onPhoto({ foto: 'upload:1', aspekt: 0.8 }), ...boxes };
  expect(textOffFaces(deck(none), '').slides[0]).toEqual(none);
});

it('judges an Austrian quote at the bottom, whatever side the draft names', () => {
  // Room at the left, but the poster quote runs across the foot of the photo.
  const s = slide({
    background: {
      kind: 'foto',
      filename: 'upload:1',
      fokus: focus(0.1, 0.8, 0.7, 0.25),
      textSeite: 'links',
    },
    items: [{ type: 'zitat', text: 'Ein Satz.', name: 'Maxi Mustergrün' }],
  });
  const spec = textOffFaces({ locale: 'de-AT', slides: [s] }, 'Text links');
  expect(spec.slides[0]!.background.kind).toBe('foto-oben');
});

it('never offers the model the focus', () => {
  expect(JSON.stringify(BACKGROUND_VARIANTS)).not.toContain('fokus');
});
