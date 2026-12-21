import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { loadYunet, type YunetDetector } from '../videoAi/faces/yunet.js';

import { faceSkipReason, hasFace, photoRefs, structuralSkipReason } from './sharepicQuality.js';

const slide = (background: unknown, items: unknown[] = []) => ({
  background,
  position: 'mitte',
  align: 'links',
  items: [{ type: 'headline', lines: ['Busse statt Stau'] }, ...items],
  logo: false,
});

const props = (...slides: unknown[]) => ({ creatorSpec: { slides }, attributions: [] });

const STOCK_FACE = 'colin-lloyd-gcfvs__17dw-unsplash.jpg'; // a crowd at a demonstration
const STOCK_PLAIN = 'piggy-bank-placeholder.jpg';

describe('structuralSkipReason', () => {
  it('lets a colour sharepic and a stock photo through', () => {
    expect(structuralSkipReason(props(slide({ kind: 'farbe', color: 'tanne' })))).toBeNull();
    expect(
      structuralSkipReason(
        props(slide({ kind: 'foto', filename: STOCK_PLAIN, textSeite: 'unten' }))
      )
    ).toBeNull();
  });

  it('never stores an own photo, wherever it sits', () => {
    expect(
      structuralSkipReason(props(slide({ kind: 'foto', filename: 'upload:1', textSeite: 'unten' })))
    ).toBe('own_photo');
    expect(
      structuralSkipReason(
        props(slide({ kind: 'farbe' }, [{ type: 'bild', quelle: 'upload:2', ausschnitt: 'voll' }]))
      )
    ).toBe('own_photo');
    expect(
      structuralSkipReason({
        ...props(slide({ kind: 'farbe' })),
        photos: [{ id: 'upload:1', url: '/api/share/abcdefghijklmnop/download' }],
      })
    ).toBe('own_photo');
  });

  it('never stores Vorlage photos, cut-outs or a Steckbrief', () => {
    expect(
      structuralSkipReason(
        props(slide({ kind: 'foto', filename: 'vorlage:anna.jpg', textSeite: 'unten' }))
      )
    ).toBe('catalogue_photo');
    expect(
      structuralSkipReason(
        props(
          slide({ kind: 'farbe' }, [
            { type: 'bild', quelle: STOCK_PLAIN, freisteller: 'ki:abcdefghijklmnopqr' },
          ])
        )
      )
    ).toBe('cut_out');
    expect(
      structuralSkipReason(props(slide({ kind: 'farbe' }, [{ type: 'steckbrief', name: 'Anna' }])))
    ).toBe('steckbrief');
  });
});

describe('photoRefs', () => {
  it('collects stock files and painted images once', () => {
    expect(
      photoRefs(
        props(
          slide({ kind: 'foto', filename: STOCK_PLAIN, textSeite: 'unten' }),
          slide({ kind: 'szene', filename: 'ki:abcdefghijklmnopqr' }),
          slide({ kind: 'foto', filename: STOCK_PLAIN, textSeite: 'oben' })
        )
      ).sort()
    ).toEqual(['ki:abcdefghijklmnopqr', STOCK_PLAIN]);
  });
});

describe('faceSkipReason', () => {
  const noFace: YunetDetector = { detect: () => Promise.resolve([]) };
  const face: YunetDetector = {
    detect: () => Promise.resolve([{ x: 0, y: 0, w: 10, h: 10, score: 0.9, landmarks: [] }]),
  };
  // A real 2x2 PNG, so the decode step runs.
  const png = () =>
    Promise.resolve(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADklEQVQImWPoAAMGCAUALK4GYSSeFPoAAAAASUVORK5CYII=',
        'base64'
      )
    );
  const photoProps = props(slide({ kind: 'foto', filename: STOCK_PLAIN, textSeite: 'unten' }));

  it('needs no detector without photos', async () => {
    const out = await faceSkipReason(props(slide({ kind: 'farbe' })), 'u', {
      loadPhoto: png,
      detector: () => Promise.resolve(null),
    });
    expect(out).toBeNull();
  });

  it('fails closed: no detector, unreadable photo or a face means no copy', async () => {
    await expect(
      faceSkipReason(photoProps, 'u', { loadPhoto: png, detector: () => Promise.resolve(null) })
    ).resolves.toBe('detector_unavailable');
    await expect(
      faceSkipReason(photoProps, 'u', {
        loadPhoto: () => Promise.resolve(null),
        detector: () => Promise.resolve(noFace),
      })
    ).resolves.toBe('photo_unreadable');
    await expect(
      faceSkipReason(photoProps, 'u', { loadPhoto: png, detector: () => Promise.resolve(face) })
    ).resolves.toBe('face');
    await expect(
      faceSkipReason(photoProps, 'u', { loadPhoto: png, detector: () => Promise.resolve(noFace) })
    ).resolves.toBeNull();
  });
});

describe('hasFace with the real YuNet model', () => {
  const stock = (file: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../public/sharepic_example_bg/${file}`, import.meta.url))
    );

  it('finds the faces in a demonstration photo and none in a stack of newspapers', async () => {
    const detector = await loadYunet();
    expect(detector).not.toBeNull();
    expect(await hasFace(detector!, stock(STOCK_FACE))).toBe(true);
    expect(await hasFace(detector!, stock('absolutvision-WYd_PkCa1BY-unsplash.jpg'))).toBe(false);
  }, 30_000);

  it('finds the faces in the same photo in black and white (1 channel)', async () => {
    const detector = await loadYunet();
    const grey = await sharp(stock(STOCK_FACE)).toColourspace('b-w').jpeg().toBuffer();
    expect((await sharp(grey).metadata()).channels).toBe(1);
    expect(await hasFace(detector!, grey)).toBe(true);
  }, 30_000);
});
