import {
  sharepicBackgroundSchema,
  sharepicItemSchema,
  sharepicSpecSchema,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));

import { CAROUSEL_STORY_TEXT } from './carouselSeiten.js';
import { DraftFailedError, draftSharepic, lacksStructure } from './draftAgent.js';
import { draftFailedBody } from './draftFailure.js';

interface DraftCall {
  schema: Record<string, unknown>;
  pinned: { provider: string; model: string };
  reasoning?: string;
  attempts: number;
  validate: (input: unknown, attempt: number, attempts: number) => { ok: boolean };
}

const needs = {
  ok: true,
  data: {
    land: 'de-DE',
    anlass: [],
    kapitel: [],
    fotos_suchen: [],
    form: 'einzelbild',
    alternativen: [],
  },
};

// What Gemma on Melious and Cortecs answered on 21.10.2026 for every draft.
const EMPTY = {
  slides: [{ align: 'links', background: {}, items: [{}], logo: true, position: 'oben' }],
};

const GOOD = {
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      logo: true,
      items: [{ type: 'headline', lines: ['Mehr Busse', 'für alle'] }],
    },
  ],
};

/** A draft with its structure in place and its content wrong: a headline without lines. */
const BROKEN = {
  slides: [{ ...GOOD.slides[0]!, items: [{ type: 'headline', lines: [] }] }],
};

/** Runs the call's own validator on `input`, as `aiObject` does. */
const answer = (input: unknown) => (call: DraftCall) => {
  // As `aiObject` does: every attempt runs the validator until one passes.
  type Checked = { ok: true; value: unknown } | { ok: false; error: string };
  let checked = { ok: false, error: '' } as Checked;
  for (let attempt = 1; attempt <= call.attempts && !checked.ok; attempt++) {
    checked = call.validate(input, attempt, call.attempts) as Checked;
  }
  return Promise.resolve(
    checked.ok ? { ok: true, data: checked.value } : { ok: false, error: checked.error }
  );
};

const draftCalls = () => aiObject.mock.calls.slice(1).map(([call]) => call as DraftCall);

beforeEach(() => {
  aiObject.mockReset();
});

describe('the draft tool schema', () => {
  const schemaOf = async (locale: 'de-DE' | 'de-AT') => {
    aiObject.mockResolvedValueOnce(needs).mockResolvedValue({ ok: false, error: 'stop' });
    await draftSharepic('Sharepic zur Mitgliederwerbung', locale).catch(() => null);
    return draftCalls()[0]!.schema;
  };

  const walk = (node: unknown, visit: (n: Record<string, unknown>) => void): void => {
    if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
    if (!node || typeof node !== 'object') return;
    visit(node as Record<string, unknown>);
    Object.values(node).forEach((n) => walk(n, visit));
  };

  it.each(['de-DE', 'de-AT'] as const)('declares every object it asks for (%s)', async (locale) => {
    // A forced tool call decodes an object without `properties` to `{}`.
    const open: unknown[] = [];
    walk(await schemaOf(locale), (n) => {
      if (n.type === 'object' && !n.properties && !n.anyOf) open.push(n);
    });
    expect(open).toEqual([]);
  });

  it('leaves content limits to the validator', async () => {
    // A grammar would cut a 25-character headline line mid-word instead of asking for a repair.
    const limits: string[] = [];
    walk(await schemaOf('de-DE'), (n) => {
      for (const key of ['maxLength', 'maxItems', 'pattern', 'exclusiveMinimum'])
        if (key in n && typeof n[key] !== 'object') limits.push(key);
    });
    expect(limits).toEqual([]);
  });

  it('offers every background, the scene included, and every item', async () => {
    const slide = ((await schemaOf('de-DE')).properties as Record<string, any>).slides.items;
    const kinds = slide.properties.background.anyOf.map(
      (v: { properties: { kind: { const: string } } }) => v.properties.kind.const
    );
    expect(kinds).toEqual([
      ...sharepicBackgroundSchema.options.map((o) => o.shape.kind.value),
      'szene',
    ]);
    const types = slide.properties.items.items.anyOf.map(
      (v: { properties: { type: { const: string } } }) => v.properties.type.const
    );
    expect(types).toEqual(sharepicItemSchema.options.map((o) => o.shape.type.value));
    expect(slide.properties.datum.properties).toHaveProperty('date');
    expect(slide.properties.ort.properties).toHaveProperty('lines');
  });
});

describe('a draft the model cannot finish', () => {
  it('gets one round on another model', async () => {
    aiObject
      .mockResolvedValueOnce(needs)
      .mockImplementationOnce(answer(EMPTY))
      .mockImplementationOnce(answer(GOOD));
    const result = await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE');
    expect(result.spec.slides[0]!.items[0]).toMatchObject({ type: 'headline' });
    const [first, rescue] = draftCalls();
    expect(first!.pinned).toEqual({ provider: 'mistral', model: 'mistral-5-flash' });
    expect(first!.reasoning).toBe('medium');
    expect(rescue!.pinned).toEqual({ provider: 'melious', model: 'gemma-4-31b:speed' });
    // The rescue is the fast way out: it keeps its own low setting.
    expect(rescue).not.toHaveProperty('reasoning');
    expect(rescue!.attempts).toBe(2);
  });

  it('is not retried when it succeeds', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementationOnce(answer(GOOD));
    await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE');
    expect(draftCalls()).toHaveLength(1);
  });
});

describe('the form the model picked', () => {
  it('falls back to a form the brief can fill when it lacks the material', async () => {
    aiObject
      .mockResolvedValueOnce({
        ...needs,
        data: { ...needs.data, form: 'diagramm', alternativen: ['einzelbild'] },
      })
      .mockImplementation(answer(GOOD));
    const result = await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE');
    expect(result.form).toBe('einzelbild');
  });

  it('falls back from a model-picked Faktenbild when the brief has no number', async () => {
    aiObject
      .mockResolvedValueOnce({
        ...needs,
        data: { ...needs.data, form: 'faktenbild', alternativen: ['einzelbild'] },
      })
      .mockImplementation(answer(GOOD));
    const result = await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE');
    expect(result.form).toBe('einzelbild');
  });

  it('builds an event sharepic without a date when the order names none', async () => {
    aiObject
      .mockResolvedValueOnce({ ...needs, data: { ...needs.data, form: 'veranstaltung' } })
      .mockImplementation(answer(GOOD));
    const result = await draftSharepic('Infoabend zur Grünen Wolke', 'de-DE');
    expect(result.form).toBe('veranstaltung');
    expect(draftCalls()).toHaveLength(1);
  });
});

describe('a draft that repeats its validation error', () => {
  it('skips the rescue model', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(BROKEN));
    await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE').catch(() => null);
    expect(draftCalls().map((c) => c.pinned.model)).toEqual(['mistral-5-flash']);
  });

  it('still rescues a draft without structure', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(EMPTY));
    await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE').catch(() => null);
    expect(draftCalls()).toHaveLength(2);
  });
});

describe('a draft that fails for good', () => {
  const failure = async () => {
    const err = await draftSharepic('Sharepic: Mehr Busse für alle', 'de-DE').catch(
      (e: unknown) => e
    );
    expect(err).toBeInstanceOf(DraftFailedError);
    return err as DraftFailedError;
  };

  it('says the model failed, not the request', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(EMPTY));
    const err = await failure();
    expect(err.failure).toEqual({ kind: 'structure' });
    const { error } = draftFailedBody(err);
    expect(error).toContain('an deinem Auftrag lag das nicht');
    expect(error).not.toContain('Formuliere');
  });

  it('says the service was unreachable', async () => {
    aiObject
      .mockResolvedValueOnce(needs)
      .mockResolvedValue({ ok: false, error: 'timeout', cause: new Error('timeout') });
    const err = await failure();
    expect(err.failure).toEqual({ kind: 'provider' });
    expect(draftFailedBody(err).error).toContain('Der KI-Dienst war gerade nicht erreichbar.');
    // The lane's fallback chain already tried the rescue model.
    expect(draftCalls()).toHaveLength(1);
  });

  it('names the form it could not build', async () => {
    // Named, not model-picked: a model-picked form without material falls back instead.
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(GOOD));
    const err = (await draftSharepic(
      'Sharepic: Mehr Busse für alle',
      'de-DE',
      null,
      [],
      {},
      'zitat'
    ).catch((e: unknown) => e)) as DraftFailedError;
    expect(err.failure).toEqual({
      kind: 'form',
      form: 'zitat',
      ask: 'den Wortlaut und die Person, die ihn sagt',
    });
    expect(draftFailedBody(err).error).toContain(
      'Als Zitat ließ sich der Auftrag nicht umsetzen – dafür brauche ich den Wortlaut und die Person, die ihn sagt.'
    );
  });

  it('names no missing material when the brief has it', async () => {
    aiObject
      .mockResolvedValueOnce({ ...needs, data: { ...needs.data, form: 'diagramm' } })
      .mockImplementation(answer(GOOD));
    const err = (await draftSharepic('Sharepic: Solarstrom 2020 12 %, 2025 31 %', 'de-DE').catch(
      (e: unknown) => e
    )) as DraftFailedError;
    expect(err.failure).toEqual({ kind: 'form', form: 'diagramm' });
    expect(draftFailedBody(err).error).toContain('ergänze, was dafür fehlt');
  });

  // Live 01.11.2026: „Andere Variante als Diagramm“ ohne eine Zahl scheiterte nach
  // fünf Modellaufrufen mit „ließ sich nicht umsetzen“.
  it('asks for the numbers of a named diagram before any model call', async () => {
    const err = (await draftSharepic(
      'Andere Variante als Diagramm. Thema: Zeit für mehr Artenschutz jetzt!',
      'de-DE',
      null,
      [],
      {},
      'diagramm'
    ).catch((e: unknown) => e)) as DraftFailedError;
    expect(aiObject).not.toHaveBeenCalled();
    expect(err.failure).toMatchObject({ kind: 'material', form: 'diagramm' });
    expect(draftFailedBody(err).error).toBe(
      'Der Entwurf ist nicht gelungen. Für die Form „Diagramm“ brauche ich mindestens zwei Zahlen, am besten mit Quelle. Schreib mir das dazu, oder wähl eine andere Form.'
    );
  });

  it('asks for the number of a named Faktenbild before any model call', async () => {
    aiObject.mockClear();
    const err = (await draftSharepic(
      'Faktenbild: Zeit für mehr Artenschutz jetzt!',
      'de-DE',
      null,
      [],
      {},
      'faktenbild'
    ).catch((e: unknown) => e)) as DraftFailedError;
    expect(aiObject).not.toHaveBeenCalled();
    expect(err.failure).toMatchObject({ kind: 'material', form: 'faktenbild' });
  });

  it('still tries a named quote: the speaker is only guessed', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(GOOD));
    await draftSharepic('Lena Grün: Busse statt Stau', 'de-DE', null, [], {}, 'zitat').catch(
      () => null
    );
    expect(aiObject).toHaveBeenCalled();
  });

  it('asks for a clearer request when the content broke a rule', async () => {
    aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(BROKEN));
    const err = await failure();
    expect(err.failure).toEqual({ kind: 'content' });
    expect(draftFailedBody(err).error).toContain('Formuliere den Auftrag etwas genauer');
  });

  it('keeps a checked draft’s failure over a later empty answer', async () => {
    aiObject
      .mockResolvedValueOnce(needs)
      .mockImplementationOnce(answer(BROKEN))
      .mockImplementationOnce(answer(EMPTY));
    expect((await failure()).failure).toEqual({ kind: 'content' });
  });

  it('counts an answer without any draft as the model’s failure', async () => {
    aiObject.mockResolvedValueOnce(needs).mockResolvedValue({ ok: false, error: 'kein JSON' });
    expect((await failure()).failure).toEqual({ kind: 'structure' });
  });
});

describe('lacksStructure', () => {
  it('tells an empty answer from one with wrong content', () => {
    expect(lacksStructure(EMPTY)).toBe(true);
    expect(lacksStructure({ slides: [] })).toBe(true);
    expect(lacksStructure(null)).toBe(true);
    expect(lacksStructure(GOOD)).toBe(false);
  });
});

describe('the story rules', () => {
  const systemFor = async (form: string, current: SharepicSpec | null = null) => {
    aiObject
      .mockResolvedValueOnce({ ok: true, data: { ...needs.data, form } })
      .mockResolvedValue({ ok: false, error: 'stop' });
    await draftSharepic('Karussell zu Mehr Busse', 'de-DE', current).catch(() => null);
    return (draftCalls()[0] as unknown as { system: string }).system;
  };

  it('go with a new carousel only', async () => {
    expect(await systemFor('karussell')).toContain(CAROUSEL_STORY_TEXT);
    aiObject.mockReset();
    expect(await systemFor('einzelbild')).not.toContain(CAROUSEL_STORY_TEXT);
    aiObject.mockReset();
    const current = sharepicSpecSchema.parse({ locale: 'de-DE', ...GOOD });
    expect(await systemFor('karussell', current)).not.toContain(CAROUSEL_STORY_TEXT);
  });
});

it('accepts a draft whose switches came as strings (#6875)', async () => {
  const quoted = {
    slides: [
      {
        ...GOOD.slides[0]!,
        logo: 'true',
        items: [
          ...GOOD.slides[0]!.items,
          { type: 'absatz', text: 'Der Bus kommt öfter.', betont: 'true' },
        ],
      },
    ],
  };
  aiObject.mockResolvedValueOnce(needs).mockImplementation(answer(quoted));
  const { spec } = await draftSharepic('Sharepic zu mehr Bussen', 'de-DE');
  expect(spec.slides[0]).toMatchObject({ logo: true, items: [{}, { betont: true }] });
});
