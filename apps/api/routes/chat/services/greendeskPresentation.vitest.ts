/**
 * Without a party, the chat builds a presentation document in the neutral
 * design instead of a canvas deck in the party's.
 */
import { promisify } from 'util';
import { gunzip } from 'zlib';

import { PRESENTATION_META_KEYS, PRESENTATION_YDOC_KEYS } from '@gruenerator/contracts';
import { bodyFragmentKey, fragmentToMarkdown } from '@gruenerator/contracts/presentations-richtext';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

const { query, values, aiObject, generateCanvasDeck } = vi.hoisted(() => {
  process.env.PRODUCT = 'greendesk';
  process.env.INSTANCE_ID = 'greendesk';
  process.env.PRIMARY_DOMAIN = 'desk.example';
  return { query: vi.fn(), values: vi.fn(), aiObject: vi.fn(), generateCanvasDeck: vi.fn() };
});

vi.mock('../../../services/ai/generate.js', () => ({ aiObject }));
vi.mock('../../../services/presentations/canvasDeckGeneration.js', () => ({ generateCanvasDeck }));
vi.mock('../../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({ insert: () => ({ values }) }),
}));

const { runDocGeneration } = await import('./artifactGeneration.js');

const { parsePresentationStructure } =
  await import('../../../services/presentations/PresentationGenerationService.js');

const deck = (body: string) => ({
  title: 'Sommerfest 2027',
  slides: [
    { layout: 'title', title: 'Sommerfest 2027', body: 'Planung', notes: '' },
    { layout: 'content', title: 'Aufgaben', body, notes: 'Kurz halten' },
  ],
});

/** Runs the model's answer through the caller's own check, as `aiObject` does. */
const answers = (raw: unknown) =>
  aiObject.mockImplementation(async (opts: { validate: (raw: unknown) => unknown }) => {
    const checked = opts.validate(raw) as { ok: boolean; value?: unknown; error?: string };
    return checked.ok ? { ok: true, data: checked.value } : { ok: false, error: checked.error };
  });

const build = () =>
  runDocGeneration({
    kind: 'presentation',
    userContent: 'Präsentation zum Sommerfest',
    req: {} as Express.Request,
    userId: 'u-1',
  });

beforeEach(() => {
  vi.clearAllMocks();
  query.mockResolvedValue([{ id: 'deck-1', title: 'Sommerfest 2027' }]);
  values.mockReturnValue({ onConflictDoNothing: async () => undefined });
});

describe('a presentation without a party', () => {
  it('is a presentation document with the slides and the neutral design', async () => {
    answers(deck('- Einladung\n- Aufbau'));

    expect(await build()).toEqual({
      documentId: 'deck-1',
      title: 'Sommerfest 2027',
      subtype: 'presentations',
      url: '/office/deck-1',
    });
    expect(generateCanvasDeck).not.toHaveBeenCalled();

    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, await promisify(gunzip)(values.mock.calls[0][0].init_data as Buffer));
    const meta = ydoc.getMap(PRESENTATION_YDOC_KEYS.meta);
    expect(meta.get(PRESENTATION_META_KEYS.brand)).toBe('neutral');
    const slides = ydoc.getArray<Y.Map<unknown>>(PRESENTATION_YDOC_KEYS.slides).toArray();
    expect(slides.map((s) => s.get('title'))).toEqual(['Sommerfest 2027', 'Aufgaben']);
    const body = ydoc.getXmlFragment(bodyFragmentKey(String(slides[1].get('id'))));
    expect(fragmentToMarkdown(body)).toContain('Einladung');
  });

  it('turns a line break the model escaped twice into a real one', () => {
    const raw = JSON.stringify(deck(String.raw`**Kern**\n\n- Einladung\n- $\nabla$`));
    expect(parsePresentationStructure(raw)?.slides[1].body).toBe(
      ['**Kern**', '', '- Einladung', String.raw`- $\nabla$`].join('\n')
    );
  });

  it('is not created with an empty slide', async () => {
    answers(deck(' '));

    expect(await build()).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
});
