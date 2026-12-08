import {
  parseSharepicChatProps,
  type SharepicSlide,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const draftSharepic = vi.fn();
vi.mock('../../../services/sharepicCreator/draftAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/sharepicCreator/draftAgent.js')>()),
  draftSharepic: (...a: unknown[]) => draftSharepic(...a),
}));

import {
  asksForAlternative,
  buildCreatorPrompt,
  createCreatorSharepic,
  reviseCreatorSharepic,
  toCreatorVariant,
} from './sharepicCreatorVariant.js';

const slide = (headline: string): SharepicSlide => ({
  background: { kind: 'farbe', color: 'tanne' },
  position: 'mitte',
  align: 'links',
  items: [{ type: 'headline', lines: [headline] }],
  logo: false,
});
const SPEC_DE: SharepicSpec = { locale: 'de-DE', slides: [slide('Busse ==statt== Stau')] };
const SPEC_AT: SharepicSpec = { locale: 'de-AT', slides: [slide('Öffis für alle')] };
const SPEC_CAROUSEL: SharepicSpec = {
  locale: 'de-DE',
  slides: [slide('A'), slide('B'), slide('C')],
};

beforeEach(() => draftSharepic.mockReset());

describe('toCreatorVariant', () => {
  it('builds one freeform variant carrying the spec', () => {
    const v = toCreatorVariant(
      { spec: SPEC_DE, chapters: [], attributions: [null] },
      { revisionOf: null, editorChangesDropped: false }
    );
    expect(v.canvasType).toBe('freeform');
    expect(v.initialProps).toEqual({ creatorSpec: SPEC_DE, attributions: [null] });
    expect(v.pages).toBeUndefined();
    expect(v.label).toBe('Sharepic');
  });

  it('carries the bericht on the props, and leaves it off when empty', () => {
    const bericht = [{ art: 'fehlt' as const, fakt: 'termin' as const }];
    const opts = { revisionOf: null, editorChangesDropped: false };
    const base = { spec: SPEC_DE, chapters: [], attributions: [null] };
    expect(toCreatorVariant({ ...base, bericht }, opts).initialProps).toMatchObject({ bericht });
    expect(toCreatorVariant({ ...base, bericht: [] }, opts).initialProps).not.toHaveProperty(
      'bericht'
    );
  });

  it('derives the alt text from the first slide without marker syntax', () => {
    const v = toCreatorVariant(
      { spec: SPEC_DE, chapters: [], attributions: [null] },
      { revisionOf: null, editorChangesDropped: false }
    );
    expect(v.altText).toBe('Busse statt Stau');
  });

  it('uses freeform-at for Austria', () => {
    const v = toCreatorVariant(
      { spec: SPEC_AT, chapters: [], attributions: [null] },
      { revisionOf: null, editorChangesDropped: false }
    );
    expect(v.canvasType).toBe('freeform-at');
  });

  it('drafts in the GRÜNE JUGEND design when the request names it', async () => {
    draftSharepic.mockResolvedValue({
      spec: { ...SPEC_DE, brand: 'gruene-jugend' },
      chapters: [],
      attributions: [null],
    });
    const v = await createCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      brand: 'gruene-jugend',
      brief: 'Mieten',
      background: null,
      avoid: null,
      locale: 'de-DE',
      userId: null,
      request: 'Mieten',
      form: null,
      oneSlide: false,
    });
    expect(draftSharepic.mock.calls.at(-1)?.[10]).toBe('gruene-jugend');
    expect(v.canvasType).toBe('freeform-gj');
  });

  it('gives a carousel one page per slide', () => {
    const v = toCreatorVariant(
      { spec: SPEC_CAROUSEL, chapters: [], attributions: [null, null, null] },
      { revisionOf: null, editorChangesDropped: false }
    );
    expect(v.initialProps).toEqual({
      creatorSpec: SPEC_CAROUSEL,
      attributions: [null, null, null],
    });
    expect(v.pages?.map((p) => p.slide)).toEqual([0, 1, 2]);
    for (const page of v.pages ?? []) {
      expect(parseSharepicChatProps(page)?.creatorSpec).toEqual(SPEC_CAROUSEL);
    }
  });

  it('marks a revision', () => {
    const v = toCreatorVariant(
      { spec: SPEC_DE, chapters: [], attributions: [null] },
      { revisionOf: 'old-id', editorChangesDropped: true }
    );
    expect(v.initialProps).toMatchObject({ revisionOf: 'old-id', editorChangesDropped: true });
    expect(v.label).toBe('Überarbeitet');
  });
});

describe('asksForAlternative', () => {
  it.each([
    'mach mal eine andere Variante',
    'lieber eine ganz andere Gestaltung',
    'noch eine Version bitte',
    'gib mir einen neuen Entwurf',
  ])('detects %s', (t) => expect(asksForAlternative(t)).toBe(true));

  it.each([
    'Headline kürzer',
    'Foto raus, grüne Fläche',
    'Datum auf Freitag',
    'neuer Vorschlag für die Headline',
    'eine andere Gestaltung der Unterzeile',
  ])('ignores the edit %s', (t) => expect(asksForAlternative(t)).toBe(false));
});

describe('buildCreatorPrompt', () => {
  it('puts the brief first, then the background', () => {
    const p = buildCreatorPrompt({
      brief: 'Sharepic zu Bussen',
      background: 'Quelle: 30 % mehr Fahrgäste',
      avoid: null,
    });
    expect(p.indexOf('Sharepic zu Bussen')).toBe(0);
    expect(p).toContain('30 % mehr Fahrgäste');
  });

  it('describes the earlier layout to avoid it', () => {
    const p = buildCreatorPrompt({ brief: 'andere Variante', background: null, avoid: SPEC_DE });
    expect(p).toContain('deutlich anders');
    expect(p).toContain('farbe');
  });

  it('stays within the draft prompt limit', () => {
    const p = buildCreatorPrompt({ brief: 'x', background: 'y'.repeat(50_000), avoid: null });
    expect(p.length).toBeLessThanOrEqual(20_000);
  });
});

describe('createCreatorSharepic / reviseCreatorSharepic', () => {
  it('drafts fresh in the requested locale', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_AT, chapters: [], attributions: [null] });
    const v = await createCreatorSharepic({
      photos: [],
      brand: null,
      brief: 'Öffis',
      background: null,
      avoid: null,
      locale: 'de-AT',
      userId: null,
      request: 'Mach ein Karussell zu den Öffis',
      form: null,
      oneSlide: false,
      sizes: ['4:5', '3:4', '1:1', '9:16'],
    });
    // The brief alone is the order: dates in the conversation material are not required.
    // The person's own words go last: only they order a form, and only the UI fixes one.
    expect(draftSharepic).toHaveBeenCalledWith(
      expect.stringContaining('Öffis'),
      'de-AT',
      null,
      [],
      {},
      null,
      'Öffis',
      null,
      null,
      false,
      null,
      false,
      'Mach ein Karussell zu den Öffis',
      false,
      ['4:5', '3:4', '1:1', '9:16']
    );
    expect(v.canvasType).toBe('freeform-at');
  });

  it('offers the alternative forms on the variant', async () => {
    draftSharepic.mockResolvedValue({
      spec: SPEC_AT,
      chapters: [],
      attributions: [null],
      form: 'einzelbild',
      alternativen: ['karussell', 'infografik'],
    });
    const v = await createCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      brand: null,
      brief: 'Öffis',
      background: null,
      avoid: null,
      locale: 'de-AT',
      userId: null,
      request: 'Mieten',
      form: null,
      oneSlide: true,
    });
    expect(v.alternativen).toEqual(['karussell', 'infografik']);
  });

  it('revises on top of the prior spec', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    const prior = { variantId: 'old', canvasType: 'freeform', props: {}, canvasId: null };
    const v = await reviseCreatorSharepic({
      photos: [],
      instruction: 'Headline kürzer',
      prior,
      spec: SPEC_DE,
      userId: null,
      sizes: ['4:5', '3:4'],
    });
    expect(draftSharepic).toHaveBeenCalledWith(
      'Headline kürzer',
      'de-DE',
      SPEC_DE,
      [],
      {},
      null,
      'Headline kürzer',
      null,
      null,
      false,
      null,
      false,
      'Headline kürzer',
      false,
      ['4:5', '3:4']
    );
    expect(v.initialProps).toMatchObject({ revisionOf: 'old' });
    expect(v.initialProps.editorChangesDropped).toBeUndefined();
  });

  it('tells the draft that the prior report said the Termin was missing', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    const prior = {
      variantId: 'old',
      canvasType: 'freeform',
      props: {
        creatorSpec: SPEC_DE,
        attributions: [],
        bericht: [{ art: 'fehlt', fakt: 'termin' }],
      },
      canvasId: null,
    };
    await reviseCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      instruction: 'Headline kürzer',
      prior,
      spec: SPEC_DE,
      userId: null,
    });
    expect(draftSharepic.mock.calls.at(-1)?.[11]).toBe(true);
  });

  it('passes the draft’s report on only when asked to, and only as `offen`', async () => {
    const prior = { variantId: 'old', canvasType: 'freeform', props: {}, canvasId: null };
    const args = {
      photos: [],
      instruction: 'Headline kürzer',
      prior,
      spec: SPEC_DE,
      userId: null,
      sizes: ['4:5', '3:4'] as const,
    };
    draftSharepic.mockResolvedValue({
      spec: SPEC_DE,
      chapters: [],
      attributions: [null],
      offen: 'Die Schrift bleibt.',
    });
    const asked = await reviseCreatorSharepic({ ...args, reportUnmet: true });
    expect(draftSharepic.mock.calls.at(-1)?.[13]).toBe(true);
    expect(asked.offen).toBe('Die Schrift bleibt.');
    expect(asked.initialProps).not.toHaveProperty('offen');

    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    const quiet = await reviseCreatorSharepic({ ...args, reportUnmet: true });
    expect(quiet).not.toHaveProperty('offen');

    const unasked = await reviseCreatorSharepic(args);
    expect(draftSharepic.mock.calls.at(-1)?.[13]).toBe(false);
    expect(unasked).not.toHaveProperty('offen');
  });

  it('flags editor changes when the prior was opened in the editor', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    const prior = { variantId: 'old', canvasType: 'freeform', props: {}, canvasId: 'c1' };
    const v = await reviseCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      instruction: 'Headline kürzer',
      prior,
      spec: SPEC_DE,
      userId: null,
    });
    expect(v.initialProps).toMatchObject({ editorChangesDropped: true });
  });
});

describe('createCreatorSharepic with a Vorlage', () => {
  it("fills the Vorlage's spec in its form instead of drafting freely", async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_CAROUSEL, chapters: [], attributions: [] });
    await createCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      brand: null,
      brief: 'Busse auf dem Land',
      background: null,
      avoid: SPEC_DE,
      locale: 'de-DE',
      userId: null,
      request: 'Mieten',
      form: null,
      oneSlide: true,
      vorlage: { form: 'karussell', spec: SPEC_CAROUSEL } as never,
    });
    const [prompt, locale, current, , , form, order, focus, brief, oneSlide] =
      draftSharepic.mock.calls[0]!;
    expect(prompt).toMatch(/^Übertrage den Inhalt dieses Beitrags[\s\S]*Busse auf dem Land$/);
    expect(prompt).not.toContain('früherer Entwurf');
    expect([locale, current, form, order]).toEqual([
      'de-DE',
      SPEC_CAROUSEL,
      'karussell',
      'Busse auf dem Land',
    ]);
    expect([focus, brief, oneSlide]).toEqual([null, null, false]);
  });

  const fill = async (vorlage: SharepicSpec, drafted: SharepicSpec) => {
    draftSharepic.mockResolvedValue({ spec: drafted, chapters: [], attributions: [] });
    const v = await createCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [],
      brand: null,
      brief: 'Gedenken',
      background: null,
      avoid: null,
      locale: drafted.locale,
      userId: null,
      request: 'Mieten',
      form: null,
      oneSlide: false,
      vorlage: { form: 'einzelbild', spec: vorlage } as never,
    });
    return (v.initialProps as { creatorSpec: SharepicSpec }).creatorSpec;
  };

  it("keeps a themed Vorlage's theme when the draft drops it", async () => {
    for (const drafted of [SPEC_DE, SPEC_AT]) {
      const spec = await fill({ ...drafted, thema: 'europa' }, drafted);
      expect(spec.thema, drafted.locale).toBe('europa');
    }
  });

  it('leaves the theme alone when the Vorlage has none or the draft chose one', async () => {
    expect((await fill(SPEC_DE, SPEC_DE)).thema).toBeUndefined();
    const own = await fill({ ...SPEC_DE, thema: 'europa' }, { ...SPEC_DE, thema: 'frauen' });
    expect(own.thema).toBe('frauen');
  });
});

describe('photos', () => {
  const PHOTO = {
    id: 'upload:1',
    url: '/api/share/abcdefghijklmnop1234/download',
    analysis: {
      motiv: 'Eine Straße',
      personen: 0,
      ruhigeSeite: 'oben' as const,
      hell: true,
      eignung: 'vollflaeche' as const,
      stichworte: [],
      analysiert: true,
    },
  };

  it('hands the photos to the draft and writes id and url into the props', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    const v = await createCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [PHOTO],
      photoBericht: [{ art: 'gestaltung', text: 'Ein Foto war zu groß.' }],
      brief: 'Mieten',
      background: null,
      avoid: null,
      locale: 'de-DE',
      brand: null,
      userId: null,
      request: 'Mieten',
      form: null,
      oneSlide: false,
    });
    expect(draftSharepic.mock.calls.at(-1)?.[3]).toEqual([PHOTO]);
    const props = parseSharepicChatProps(v.initialProps);
    expect(props?.photos).toEqual([{ id: 'upload:1', url: PHOTO.url }]);
    expect(props?.bericht).toEqual([{ art: 'gestaltung', text: 'Ein Foto war zu groß.' }]);
  });

  it('writes no photos field without photos', () => {
    const v = toCreatorVariant(
      { spec: SPEC_DE, chapters: [], attributions: [null] },
      { revisionOf: null, editorChangesDropped: false, photos: [] }
    );
    expect(v.initialProps).not.toHaveProperty('photos');
  });

  it('revises with the photos', async () => {
    draftSharepic.mockResolvedValue({ spec: SPEC_DE, chapters: [], attributions: [null] });
    await reviseCreatorSharepic({
      sizes: ['4:5', '3:4'],
      photos: [PHOTO],
      instruction: 'kürzer',
      prior: { variantId: 'v1', canvasType: 'freeform', props: {}, canvasId: null },
      spec: SPEC_DE,
      userId: null,
    });
    expect(draftSharepic.mock.calls.at(-1)?.[3]).toEqual([PHOTO]);
  });
});
