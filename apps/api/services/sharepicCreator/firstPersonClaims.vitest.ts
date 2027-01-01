import { type SharepicSpec } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));

import { withoutInventedFirstPerson } from './firstPersonClaims.js';

const SOURCE =
  'Lena Hoffmann stellt sich vor. Wer im Krankenhaus Spätschicht hat, kommt nicht heim.';
const slide = (...items: SharepicSpec['slides'][number]['items']) => ({
  background: { kind: 'farbe' as const, color: 'tanne' as const },
  position: 'oben' as const,
  align: 'links' as const,
  logo: false,
  items,
});
const spec: SharepicSpec = {
  locale: 'de-DE',
  slides: [
    slide({ type: 'headline', lines: ['Der letzte Bus'] }),
    slide(
      { type: 'headline', lines: ['Ich bin', 'Lena Hoffmann.'] },
      { type: 'absatz', text: 'Im Krankenhaus habe **ich** Spätschicht.' }
    ),
  ],
};

beforeEach(() => {
  aiObject.mockReset();
});

const found = (...angedichtet: number[]) => ({ ok: true, data: { angedichtet } });
const written = (...saetze: string[]) => ({
  ok: true,
  data: Object.fromEntries(saetze.map((satz, i) => [`satz${i + 1}`, satz])),
});
const texts = (of: SharepicSpec) =>
  of.slides.flatMap((s) =>
    s.items.map((i) => (i.type === 'headline' ? i.lines : 'text' in i ? i.text : null))
  );

describe('withoutInventedFirstPerson', () => {
  it('rewrites only the invented sentence', async () => {
    aiObject
      .mockResolvedValueOnce(found(2))
      .mockResolvedValueOnce(written('"Wer **Spätschicht** hat, kommt nicht heim."`'));
    expect(texts(await withoutInventedFirstPerson(spec, SOURCE))).toEqual([
      ['Der letzte Bus'],
      ['Ich bin', 'Lena Hoffmann.'],
      'Wer **Spätschicht** hat, kommt nicht heim.',
    ]);
    const [find, rewrite] = aiObject.mock.calls.map((c) => (c[0] as { prompt: string }).prompt);
    expect(find).toContain('1. Ich bin / Lena Hoffmann.\n2. Im Krankenhaus');
    expect(find).not.toContain('Der letzte Bus');
    expect(rewrite).not.toContain('Ich bin / Lena Hoffmann.');
  });

  it('wraps a headline anew when its lines got too long, without tearing a mark apart', async () => {
    aiObject
      .mockResolvedValueOnce(found(1))
      .mockResolvedValueOnce(written('Wer Spätschicht hat, / kommt ohne Auto ==nicht heim.=='));
    const next = await withoutInventedFirstPerson(spec, SOURCE);
    expect(texts(next)[1]).toEqual(['Wer Spätschicht', 'hat, kommt ohne', 'Auto nicht heim.']);
  });

  it('keeps a sentence whose rewrite brings a figure the order lacks', async () => {
    aiObject
      .mockResolvedValueOnce(found(2))
      .mockResolvedValueOnce(written('500 Menschen haben Spätschicht.'));
    expect(await withoutInventedFirstPerson(spec, SOURCE)).toBe(spec);
  });

  it('breaks a headline at the spaced slash only', async () => {
    aiObject
      .mockResolvedValueOnce(found(1))
      .mockResolvedValueOnce(written('Wer 24/7 pflegt, / braucht Hilfe.'));
    const next = await withoutInventedFirstPerson(spec, `${SOURCE} 24/7`);
    expect(texts(next)[1]).toEqual(['Wer 24/7 pflegt,', 'braucht Hilfe.']);
  });

  it('leaves a sentence alone that the order says word for word', async () => {
    const order = 'Ich bin Lena Hoffmann! Im Krankenhaus habe ich  Spätschicht, sagt sie.';
    expect(await withoutInventedFirstPerson(spec, order)).toBe(spec);
    expect(aiObject).not.toHaveBeenCalled();
  });

  it('asks nothing when nobody speaks as „ich“, nor about a quote', async () => {
    const quiet: SharepicSpec = {
      locale: 'de-DE',
      slides: [
        slide({ type: 'headline', lines: ['Nicht mit uns', 'Wichtig: gleich'] }),
        slide({ type: 'zitat', text: 'Ich will mehr Busse.', name: 'Lena Hoffmann' }),
      ],
    };
    expect(await withoutInventedFirstPerson(quiet, SOURCE)).toBe(quiet);
    expect(aiObject).not.toHaveBeenCalled();
  });

  it('keeps the draft when a request fails', async () => {
    aiObject.mockResolvedValueOnce({ ok: false, error: 'x' });
    expect(await withoutInventedFirstPerson(spec, SOURCE)).toBe(spec);
    aiObject.mockRejectedValueOnce(new Error('down'));
    expect(await withoutInventedFirstPerson(spec, SOURCE)).toBe(spec);
    aiObject.mockResolvedValueOnce(found(2)).mockResolvedValueOnce({ ok: false, error: 'x' });
    expect(await withoutInventedFirstPerson(spec, SOURCE)).toBe(spec);
  });
});
