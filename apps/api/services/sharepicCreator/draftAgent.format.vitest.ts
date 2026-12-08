import { type SharepicSpec } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));

import { draftSharepic } from './draftAgent.js';

const slide: SharepicSpec['slides'][number] = {
  background: { kind: 'farbe', color: 'tanne' },
  position: 'mitte',
  align: 'links',
  items: [{ type: 'headline', lines: ['Klimaschutz', 'vor Ort'] }],
  logo: false,
};
const needs = { land: 'de-DE', anlass: [], kapitel: [], fotos_suchen: [] };

describe('draftSharepic — format on a revision', () => {
  it('keeps the draft format when the model leaves it out', async () => {
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: { locale: 'de-DE', slides: [slide] }, scene: null },
    });
    const current: SharepicSpec = {
      locale: 'de-DE',
      format: 'post-portrait-tall',
      slides: [slide],
    };

    const { spec } = await draftSharepic('Mach die Headline kürzer', 'de-DE', current);

    expect(spec.format).toBe('post-portrait-tall');
  });

  it('takes the format the model names', async () => {
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: { locale: 'de-DE', format: 'post-portrait', slides: [slide] }, scene: null },
    });
    const current: SharepicSpec = {
      locale: 'de-DE',
      format: 'post-portrait-tall',
      slides: [slide],
    };

    const { spec } = await draftSharepic('Bitte wieder 4:5', 'de-DE', current);

    expect(spec.format).toBe('post-portrait');
  });
});

describe('draftSharepic — sizes the client can show', () => {
  const LEGACY = ['4:5', '3:4'] as const;
  const call = (
    current: SharepicSpec | null,
    sizes?: readonly ('4:5' | '3:4' | '1:1' | '9:16')[]
  ) => {
    const args = [
      'Ein Sharepic',
      'de-DE',
      current,
      [],
      {},
      null,
      'Ein Sharepic',
      null,
      null,
      false,
      null,
      false,
      'Ein Sharepic',
    ] as const;
    // Without sizes the call ends before them: the default is under test.
    return sizes ? draftSharepic(...args, false, sizes) : draftSharepic(...args);
  };
  const schemaFormats = (callIndex: number): string[] =>
    (
      aiObject.mock.calls[callIndex]![0] as {
        schema: { properties: { format: { enum: string[] } } };
      }
    ).schema.properties.format.enum;
  const systemOf = (callIndex: number): string =>
    (aiObject.mock.calls[callIndex]![0] as { system: string }).system;

  function answer(format?: string): void {
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: { locale: 'de-DE', ...(format && { format }), slides: [slide] }, scene: null },
    });
  }

  it('offers all four formats and adds no note without the argument', async () => {
    answer();
    await call(null);
    expect(schemaFormats(1)).toHaveLength(4);
    expect(systemOf(1)).not.toContain('Größen in dieser App-Version');
  });

  it('limits schema and prompt to the declared sizes', async () => {
    answer();
    await call(null, LEGACY);
    expect(schemaFormats(1)).toEqual(['post-portrait', 'post-portrait-tall']);
    expect(systemOf(1)).toContain('Größen in dieser App-Version: 4:5, 3:4');
  });

  it('drops a size the model names although the client cannot show it', async () => {
    answer('profile-square');
    const { spec } = await call(null, LEGACY);
    expect(spec.format).toBeUndefined();
  });

  it('keeps a named size when the client declared all four', async () => {
    answer('story-portrait');
    const { spec } = await call(null, ['4:5', '3:4', '1:1', '9:16']);
    expect(spec.format).toBe('story-portrait');
  });

  it('keeps the format of a 1:1 deck for a web-style call (no argument, no note)', async () => {
    answer();
    const square: SharepicSpec = { locale: 'de-DE', format: 'profile-square', slides: [slide] };
    const { spec } = await call(square);
    expect(spec.format).toBe('profile-square');
    expect(systemOf(1)).not.toContain('Größen in dieser App-Version');
  });

  it('composes a stored Vorlage in a size the client cannot show in the default size', async () => {
    answer();
    const square: SharepicSpec = { locale: 'de-DE', format: 'profile-square', slides: [slide] };
    const { spec } = await call(square, LEGACY);
    expect(spec.format).toBeUndefined();
  });
});

describe('draftSharepic — focus on a revision', () => {
  const current: SharepicSpec = { locale: 'de-DE', slides: [slide, slide, slide] };
  const promptsOf = (): string[] =>
    aiObject.mock.calls.map((c) => (c[0] as { prompt: string }).prompt);

  function answer(): void {
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: current, scene: null },
    });
  }

  it('limits the change to the focused slide and names the selection', async () => {
    answer();
    await draftSharepic('Kürzer', 'de-DE', current, [], {}, null, 'Kürzer', {
      slide: 1,
      elements: ['sc-0-headline'],
    });

    for (const prompt of promptsOf()) {
      expect(prompt).toContain(
        'Ändere nur Folie 2, außer der Wunsch betrifft ausdrücklich das ganze Karussell'
      );
      expect(prompt).toContain(
        'Gemeint ist: Folie 2, Element 1 (Überschrift „Klimaschutz vor Ort“, im Entwurf slides[1].items[0]).'
      );
    }
  });

  it('names the item a selected element belongs to, in German', async () => {
    const zahlSlide: SharepicSpec['slides'][number] = {
      ...slide,
      items: [
        { type: 'dachzeile', text: 'Mobilitätswende in Musterstadt' },
        { type: 'zahl', stil: 'stapel', wert: '500', label: 'neue Radwege bis 2028' },
      ],
    };
    const single: SharepicSpec = { locale: 'de-DE', slides: [zahlSlide] };
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: single, scene: null },
    });
    await draftSharepic('Mach dieses Element kleiner', 'de-DE', single, [], {}, null, 'x', {
      slide: 0,
      elements: ['sc-1-zahl-wert', 'sc-1-zahl-label', 'logo'],
    });

    for (const prompt of promptsOf()) {
      expect(prompt).toContain(
        'Gemeint ist: Folie 1, Element 2 (Zahl „500 · neue Radwege bis 2028“, im Entwurf slides[0].items[1]).'
      );
      expect(prompt).toContain('Außerdem ausgewählt: logo.');
    }
  });

  it('adds nothing without a focus', async () => {
    answer();
    await draftSharepic('Kürzer', 'de-DE', current);

    for (const prompt of promptsOf()) expect(prompt).not.toContain('Ändere nur Folie');
  });
});

describe('draftSharepic — a revision changes only what was asked', () => {
  const current: SharepicSpec = { locale: 'de-DE', slides: [slide] };
  const RULE =
    'Ändere nur, was verlangt ist. Alles andere – Texte, Farben, Hintergrund, Layout, Folienzahl – bleibt exakt wie in der aktuellen Fassung.';
  const promptsOf = (): string[] =>
    aiObject.mock.calls.map((c) => (c[0] as { prompt: string }).prompt);

  it('tells both calls to keep everything else', async () => {
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: current, scene: null },
    });
    await draftSharepic('Verschieb den Text nach oben', 'de-DE', current);

    const prompts = promptsOf();
    expect(prompts).toHaveLength(2);
    for (const prompt of prompts) expect(prompt).toContain(RULE);
  });

  it('leaves a fresh draft without it', async () => {
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: { spec: current, scene: null },
    });
    await draftSharepic('Sharepic: Mehr Radwege', 'de-DE');

    for (const prompt of promptsOf()) expect(prompt).not.toContain(RULE);
  });
});

describe('draftSharepic — a colour outside the palette', () => {
  const current: SharepicSpec = { locale: 'de-DE', slides: [slide] };

  it('names the closest colour up front, takes the off-palette value without a retry and says so', async () => {
    aiObject.mockReset();
    aiObject.mockResolvedValueOnce({ ok: true, data: needs }).mockResolvedValueOnce({
      ok: true,
      data: {
        spec: {
          ...current,
          slides: [{ ...slide, background: { kind: 'farbe', color: 'hellgrau' } }],
        },
        scene: null,
      },
    });
    const out = await draftSharepic('Ändere die Hintergrundfarbe auf Sand', 'de-DE', current);

    const draftCall = aiObject.mock.calls[1]![0] as {
      prompt: string;
      validate: (input: unknown) => { ok: boolean; value?: { spec: SharepicSpec } };
    };
    expect(draftCall.prompt).toContain('„Sand“ gibt es im Sharepic-Baukasten nicht');
    const checked = draftCall.validate({
      locale: 'de-DE',
      slides: [{ ...slide, background: { kind: 'farbe', color: 'sand' } }],
    });
    expect(checked.ok).toBe(true);
    expect(checked.value?.spec.slides[0]!.background).toEqual({ kind: 'farbe', color: 'creme' });
    expect(out.hinweis).toBe('Sand gibt es im Sharepic-Baukasten nicht – ich habe Creme genommen.');
  });
});
