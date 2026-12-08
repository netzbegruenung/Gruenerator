import { type SharepicSpec } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));

import { draftSharepic } from './draftAgent.js';
import { chapterText } from './styleguide.js';

type Validate = (
  input: unknown,
  attempt?: number,
  attempts?: number
) => { ok: boolean; error?: string; value?: unknown };

const current: SharepicSpec = {
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'farbe', color: 'mint' },
      position: 'mitte',
      align: 'links',
      logo: true,
      items: [
        {
          type: 'zitat',
          text: 'Klimaschutz ist Gerechtigkeit',
          name: 'Anna Beispiel',
          funktion: 'Landtagsabgeordnete',
        },
      ],
    },
  ],
};
const withoutFunction = {
  slides: [
    {
      ...current.slides[0],
      items: [{ type: 'zitat', text: 'Klimaschutz ist Gerechtigkeit', name: 'Anna Beispiel' }],
    },
  ],
};
const needs = {
  land: 'de-DE',
  anlass: ['zitat'],
  kapitel: ['liste-zahl'],
  fotos_suchen: [],
  form: 'zitat',
  alternativen: [],
};

let validate: Validate = () => ({ ok: false });
let system = '';

beforeEach(() => {
  aiObject.mockReset();
  aiObject
    .mockResolvedValueOnce({ ok: true, data: needs })
    .mockImplementationOnce((call: { validate: Validate; system: string }) => {
      validate = call.validate;
      system = call.system;
      return Promise.resolve({
        ok: true,
        data: { spec: { ...current }, scene: null },
      });
    });
});

describe('draftSharepic — a revision', () => {
  it('leaves the needs step’s chapters and examples out (#4252)', async () => {
    const result = await draftSharepic('Mach die Headline kürzer', 'de-DE', current);
    expect(system).not.toContain(chapterText('liste-zahl'));
    expect(result.chapters).toEqual([]);
  });

  it('rejects a draft that drops a field the request does not name, then restores it', async () => {
    await draftSharepic('Mach die Headline kürzer und knackiger', 'de-DE', current);
    const first = validate(withoutFunction, 1, 3);
    expect(first.ok).toBe(false);
    expect(first.error).toContain('funktion „Landtagsabgeordnete“');
    expect(validate(withoutFunction, 2, 3).ok).toBe(false);
    const last = validate(withoutFunction, 3, 3) as {
      ok: true;
      value: { spec: SharepicSpec; kept: string | null };
    };
    expect(last.ok).toBe(true);
    expect(last.value.spec.slides[0]!.items[0]).toMatchObject({ funktion: 'Landtagsabgeordnete' });
    expect(last.value.kept).toContain('Landtagsabgeordnete');
  });

  it('restores on the model’s last attempt, however often validate ran before', async () => {
    await draftSharepic('Mach die Headline kürzer und knackiger', 'de-DE', current);
    // Attempts 1 and 2 threw: the first validate call already is the last attempt.
    expect(validate(withoutFunction, 3, 3).ok).toBe(true);
  });

  describe('the report of what it could not do (offen)', () => {
    const edited = {
      slides: [
        {
          ...current.slides[0],
          items: [
            {
              type: 'zitat',
              text: 'Klimaschutz ist Gerechtigkeit',
              name: 'Anna Beispiel',
              funktion: 'Landtagsabgeordnete',
            },
          ],
        },
      ],
    };
    /** `reportUnmet` is the 14th argument; the ones before it keep their defaults. */
    const report = (prompt: string) =>
      draftSharepic(
        prompt,
        'de-DE',
        current,
        [],
        {},
        null,
        prompt,
        null,
        null,
        false,
        null,
        false,
        prompt,
        true
      );
    type Call = { schema: { properties: Record<string, unknown> }; prompt: string };
    const capture = (out: { current: Call | null }, data: unknown) => {
      aiObject.mockReset();
      aiObject
        .mockResolvedValueOnce({ ok: true, data: needs })
        .mockImplementationOnce((call: Call) => {
          out.current = call;
          return Promise.resolve({ ok: true, data });
        });
    };

    it('offers the field only when the caller asks for the report', async () => {
      const seen: { current: Call | null } = { current: null };
      const data = { spec: { ...current }, scene: null };
      capture(seen, data);
      await report('Mach die Headline kürzer');
      expect(seen.current!.schema.properties).toHaveProperty('offen');
      expect(seen.current!.prompt).toContain('"offen"');

      // Any other caller of a revision: schema and prompt as before.
      capture(seen, data);
      await draftSharepic('Mach die Headline kürzer', 'de-DE', current);
      expect(seen.current!.schema.properties).not.toHaveProperty('offen');
      expect(seen.current!.prompt).not.toContain('"offen"');
    });

    it('never offers it on a first draft, even when asked', async () => {
      const seen: { current: Call | null } = { current: null };
      capture(seen, { spec: { ...current }, scene: null });
      await draftSharepic(
        'Ein Zitat von Anna',
        'de-DE',
        null,
        [],
        {},
        null,
        'Ein Zitat von Anna',
        null,
        null,
        false,
        null,
        false,
        'Ein Zitat von Anna',
        true
      );
      expect(seen.current!.schema.properties).not.toHaveProperty('offen');
    });

    it('takes the report off the answer: clipped, and never in the spec', async () => {
      await report('Mach die Headline kürzer');
      const long = 'x'.repeat(300);
      const out = validate({ ...edited, offen: `  Die Zeile  bleibt.${long}` }, 1, 3) as {
        ok: true;
        value: { spec: SharepicSpec; offen: string | null };
      };
      expect(out.ok).toBe(true);
      expect(out.value.offen).toMatch(/^Die Zeile bleibt\./);
      expect(out.value.offen!.length).toBe(200);
      expect(out.value.spec).not.toHaveProperty('offen');
    });

    it('treats an empty report as none', async () => {
      await report('Mach die Headline kürzer');
      const out = validate({ ...edited, offen: '  ' }, 1, 3) as {
        ok: true;
        value: { offen: string | null };
      };
      expect(out.ok).toBe(true);
      expect(out.value.offen).toBeNull();
    });

    it('returns the report next to the spec, and nothing without the option', async () => {
      const data = { spec: { ...current }, scene: null, offen: 'Eine Schriftart gibt es nicht.' };
      aiObject.mockReset();
      aiObject
        .mockResolvedValueOnce({ ok: true, data: needs })
        .mockResolvedValueOnce({ ok: true, data });
      const result = await report('Andere Schrift');
      expect(result.offen).toBe('Eine Schriftart gibt es nicht.');
      expect(result.spec).not.toHaveProperty('offen');

      // Without the option the draft never reads the field: whatever the model wrote stays unread.
      aiObject.mockReset();
      aiObject
        .mockResolvedValueOnce({ ok: true, data: needs })
        .mockImplementationOnce((call: { validate: Validate }) => {
          validate = call.validate;
          return Promise.resolve({ ok: true, data: { spec: { ...current }, scene: null } });
        });
      await draftSharepic('Andere Schrift', 'de-DE', current);
      const out = validate({ ...edited, offen: 'Etwas.' }, 1, 3) as {
        ok: true;
        value: { offen?: string | null };
      };
      expect(out.value.offen).toBeNull();
    });

    it('does not attach the report of a rejected attempt to the accepted one', async () => {
      // The real attempt loop: attempt 1 is rejected (the zitat lost its funktion) and carries a
      // report; attempt 2 is accepted without one.
      aiObject.mockReset();
      aiObject
        .mockResolvedValueOnce({ ok: true, data: needs })
        .mockImplementationOnce(async (call: { validate: Validate }) => {
          const first = call.validate({ ...withoutFunction, offen: 'Falscher Bericht.' }, 1, 3);
          expect(first.ok).toBe(false);
          const second = call.validate(edited, 2, 3) as { ok: true; value: unknown };
          expect(second.ok).toBe(true);
          return { ok: true, data: second.value };
        });
      const result = await report('Mach die Headline kürzer und knackiger');
      expect(result).not.toHaveProperty('offen');
    });
  });

  it('lets a field go when the request names it', async () => {
    await draftSharepic('Entferne die Funktion unter dem Namen', 'de-DE', current);
    expect(validate(withoutFunction, 1, 3).ok).toBe(true);
  });

  it('lets a field go when only the brief names it, on a bare confirmation', async () => {
    await draftSharepic(
      'Ja, mach das',
      'de-DE',
      current,
      [],
      {},
      null,
      'Ja, mach das',
      null,
      'Lass die Funktion unter dem Namen weg'
    );
    expect(validate(withoutFunction, 1, 3).ok).toBe(true);
  });

  it('reads no conversation material from the prompt as the request', async () => {
    await draftSharepic(
      'Ja, mach das\n\nRecherchierte Quellen dazu:\nDie Funktion des Gesetzes …',
      'de-DE',
      current,
      [],
      {},
      null,
      'Ja, mach das',
      null,
      'Kürze die Headline'
    );
    expect(validate(withoutFunction, 1, 3).ok).toBe(false);
  });

  describe('on a carousel slide the request names', () => {
    const slide = (lines: string[]) => ({
      background: { kind: 'farbe' as const, color: 'tanne' as const },
      position: 'mitte' as const,
      align: 'links' as const,
      logo: false,
      items: [{ type: 'headline' as const, lines }],
    });
    const deck: SharepicSpec = {
      locale: 'de-DE',
      slides: [slide(['5 Gründe für', 'mehr Radwege']), slide(['Sicherer', 'für alle'])],
    };
    const sent = (slides: unknown[]) => ({ slides });

    it('rejects a draft that hands the named slide back unchanged, then lets it pass', async () => {
      await draftSharepic('bei der 1. slide einen anderen text wählen', 'de-DE', deck);
      const same = sent(deck.slides);
      const first = validate(same, 1, 3);
      expect(first.ok).toBe(false);
      expect(first.error).toContain('Folie 1 ist unverändert');
      expect(validate(same, 3, 3).ok).toBe(true);
    });

    it('takes a changed key order for no change', async () => {
      await draftSharepic('Slide 2 anderer Text', 'de-DE', deck);
      const reordered = sent(deck.slides.map(({ logo, ...rest }) => ({ logo, ...rest })));
      expect(validate(reordered, 1, 3).error).toContain('Folie 2 ist unverändert');
    });

    it('accepts the rewritten slide', async () => {
      await draftSharepic('bei der 1. slide einen anderen text wählen', 'de-DE', deck);
      expect(validate(sent([slide(['Mehr Platz', 'fürs Rad']), deck.slides[1]]), 1, 3).ok).toBe(
        true
      );
    });

    it('also holds a slide named by what it shows', async () => {
      const listed: SharepicSpec = {
        ...deck,
        slides: [
          deck.slides[0]!,
          { ...deck.slides[1]!, items: [{ type: 'liste', items: ['Sicherer', 'Gesünder'] }] },
        ],
      };
      await draftSharepic('Die Folie mit der Liste bitte anders formulieren', 'de-DE', listed);
      expect(validate(sent(listed.slides), 1, 3).error).toContain('Folie 2 ist unverändert');
    });

    it('does not insist on a quote slide, whose words only the request gives', async () => {
      const quotes: SharepicSpec = { ...deck, slides: [deck.slides[0]!, current.slides[0]!] };
      await draftSharepic('bei der 2. slide einen anderen text wählen', 'de-DE', quotes);
      expect(validate(sent(quotes.slides), 1, 3).ok).toBe(true);
    });
  });
});
