import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DraftFailedError } from '../../../services/sharepicCreator/draftAgent.js';
import { ARTIFACT_CONFIRMATION_TEXTS } from '../services/artifactConfirmations.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const resolveTarget = vi.fn<(...a: unknown[]) => unknown>();
const reviseCreatorSharepic = vi.fn<(...a: unknown[]) => unknown>();
vi.mock('../services/sharepicLoopTarget.js', () => ({
  resolveLoopSharepicTarget: (...a: unknown[]) => resolveTarget(...a),
}));
vi.mock('../services/sharepicCreatorVariant.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/sharepicCreatorVariant.js')>()),
  reviseCreatorSharepic: (...a: unknown[]) => reviseCreatorSharepic(...a),
}));

const { makeEditSharepicTool, makeReadSharepicTool } = await import('./sharepicLoopTools.js');

const slide = (headline: string) => ({
  background: { kind: 'farbe', color: 'tanne' },
  position: 'mitte',
  align: 'links',
  items: [{ type: 'headline', lines: [headline] }],
  logo: false,
});
const SPEC = { locale: 'de-DE', slides: [slide('Busse ==statt== Stau')] };
const target = {
  prior: { variantId: 'v1', canvasType: 'freeform', props: {}, canvasId: null },
  props: { creatorSpec: SPEC },
};

type SseEvent = { type: string; payload: unknown };
function setup() {
  const events: SseEvent[] = [];
  const sse = { send: (type: string, payload: unknown) => events.push({ type, payload }) };
  const state = {
    agentConfig: { userId: 'u1' },
    currentSharepic: null,
    sharepicSizes: ['4:5', '3:4', '1:1', '9:16'],
  } as unknown as ChatGraphState;
  const ctx = { sse, state, threadId: 't1' } as never;
  const run = (t: unknown, input: unknown, options?: unknown) =>
    (t as { execute: (i: unknown, o?: unknown) => Promise<Record<string, unknown>> }).execute(
      input,
      options
    );
  return { events, ctx, run };
}

beforeEach(() => {
  resolveTarget.mockReset();
  reviseCreatorSharepic.mockReset();
});

describe('read_sharepic', () => {
  it('returns id, slide count and the compact texts', async () => {
    resolveTarget.mockResolvedValue(target);
    const { ctx, run } = setup();
    const out = await run(makeReadSharepicTool(ctx), {});
    expect(out).toMatchObject({ variantId: 'v1', slideCount: 1 });
    expect(out.beschreibung).toContain('Busse statt Stau');
    expect(out.beschreibung).toContain('color: tanne');
    expect(out.beschreibung).toContain('Größe 4:5');
  });

  it('returns the creation report as lines', async () => {
    resolveTarget.mockResolvedValue({
      ...target,
      props: { ...target.props, bericht: [{ art: 'fehlt', fakt: 'termin' }] },
    });
    const { ctx, run } = setup();
    const out = await run(makeReadSharepicTool(ctx), {});
    expect(String(out.bericht)).toContain('Beim Erstellen: Termin fehlte');
  });

  it('reports an error when there is no creator sharepic', async () => {
    resolveTarget.mockResolvedValue(null);
    const { ctx, run } = setup();
    expect(await run(makeReadSharepicTool(ctx), {})).toHaveProperty('error');
  });
});

describe('edit_sharepic', () => {
  it('emits sharepic_complete and returns the variants of a real change', async () => {
    resolveTarget.mockResolvedValue(target);
    const variant = {
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] }, revisionOf: 'v1' },
    };
    reviseCreatorSharepic.mockResolvedValue(variant);
    const { ctx, events, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'Headline: Neu' });
    expect(out).toMatchObject({ variantId: 'v2', unchanged: false, variants: [variant] });
    expect(events.find((e) => e.type === 'sharepic_complete')?.payload).toMatchObject({
      variants: [variant],
      review: { brief: 'Headline: Neu', mode: 'edit' },
    });
    expect(reviseCreatorSharepic.mock.calls[0]?.[0]).toMatchObject({
      instruction: 'Headline: Neu',
      userId: 'u1',
    });
  });

  it('passes the draft’s own report of an unmet wish to the planner, the state and the writer', async () => {
    resolveTarget.mockResolvedValue(target);
    const variant = {
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] } },
    };
    reviseCreatorSharepic.mockResolvedValue({
      ...variant,
      offen: 'Die Überschrift blieb, nur die Unterzeile ist kürzer.',
    });
    const { ctx, events, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'Mach die Überschrift kürzer' });
    expect(out).toMatchObject({
      unchanged: false,
      nichtUmgesetzt: 'Die Überschrift blieb, nur die Unterzeile ist kürzer.',
    });
    expect((ctx as { state: ChatGraphState }).state.chatSharepicUnmet).toBe(
      'Die Überschrift blieb, nur die Unterzeile ist kürzer.'
    );
    // Only this tool asks the draft for the report.
    expect(reviseCreatorSharepic.mock.calls[0]?.[0]).toMatchObject({ reportUnmet: true });
    // The report is not variant data: the card never carries it.
    const sent = (
      events.find((e) => e.type === 'sharepic_complete')?.payload as { variants: object[] }
    ).variants[0];
    expect(sent).not.toHaveProperty('offen');
    expect(out.variants).toEqual([variant]);
  });

  it('changes nothing without a report', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] } },
    });
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'Headline: Neu' });
    expect(out).not.toHaveProperty('nichtUmgesetzt');
    expect((ctx as { state: ChatGraphState }).state.chatSharepicUnmet).toBeNull();
  });

  it('keeps the unchanged error to the fixed text and hands the reason over separately', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: structuredClone(SPEC), revisionOf: 'v1' },
      offen: 'Eine Schriftart gibt es nicht.',
    });
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'andere Schrift' });
    expect(out).toMatchObject({
      unchanged: true,
      nichtUmgesetzt: 'Eine Schriftart gibt es nicht.',
    });
    expect(out.error).toBe(ARTIFACT_CONFIRMATION_TEXTS.sharepicUnchanged);
    const state = (ctx as { state: ChatGraphState }).state;
    expect(state.editorEditUnchanged).toBe(ARTIFACT_CONFIRMATION_TEXTS.sharepicUnchanged);
    expect(state.chatSharepicUnmet).toBe('Eine Schriftart gibt es nicht.');
  });

  it('lets the last call decide: a second call without a report clears the first', async () => {
    resolveTarget.mockResolvedValue(target);
    const variant = (text: string) => ({
      id: text,
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide(text)] } },
    });
    reviseCreatorSharepic
      .mockResolvedValueOnce({ ...variant('Eins'), offen: 'X ging nicht.' })
      .mockResolvedValueOnce(variant('Zwei'));
    const { ctx, run } = setup();
    const t = makeEditSharepicTool(ctx);
    await run(t, { anweisung: 'a' });
    expect((ctx as { state: ChatGraphState }).state.chatSharepicUnmet).toBe('X ging nicht.');
    await run(t, { anweisung: 'b' });
    expect((ctx as { state: ChatGraphState }).state.chatSharepicUnmet).toBeNull();
  });

  it('carries the report of the new variant', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: {
        creatorSpec: { ...SPEC, slides: [slide('Neu')] },
        attributions: [null],
        bericht: [{ art: 'fehlt', fakt: 'termin' }],
      },
    });
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'Headline: Neu' });
    expect(String(out.bericht)).toContain('Beim Erstellen: Termin fehlte');
  });

  it('answers unchanged as a failed step without a card', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: structuredClone(SPEC), revisionOf: 'v1' },
    });
    const { ctx, events, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'mach es besser' });
    expect(out).toMatchObject({ unchanged: true });
    // The tool card shows `error` verbatim — no instruction to the model in it (#5512).
    expect(out.error).toBe(ARTIFACT_CONFIRMATION_TEXTS.sharepicUnchanged);
    expect(out.variants).toBeUndefined();
    expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
  });

  // Live: „Format auf 1:1 ändern" on a 4:5 creator. The draft wrote the default format
  // down, the step came back green and its text was the request itself.
  it('calls a draft that only spells out the default size unchanged', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...structuredClone(SPEC), format: 'post-portrait' } },
    });
    const { ctx, events, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), {
      anweisung: 'Format auf 1:1 (quadratisch) ändern',
    });
    expect(out).toMatchObject({ unchanged: true });
    expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    expect((ctx as { state: ChatGraphState }).state.chatSharepicEdits).toBeUndefined();
  });

  it('reports what changed and the real size, never the wording of the request', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] } },
    });
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), {
      anweisung: 'Format auf 1:1 (quadratisch) ändern',
    });
    expect(out.summary).toBe(
      'Sharepic überarbeitet (1 Folie(n), Größe 4:5): Überschrift jetzt „Neu“.'
    );
    expect(String(out.summary)).not.toContain('1:1');
    expect((ctx as { state: ChatGraphState }).state.chatSharepicEdits).toEqual([out.summary]);
  });

  it('names a size the draft really set', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, format: 'post-portrait-tall' } },
    });
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'bitte in 3:4' });
    expect(out.summary).toBe('Sharepic überarbeitet (1 Folie(n), Größe 3:4): Größe jetzt 3:4.');
  });

  describe('groesse', () => {
    it('resizes without a draft and keeps texts, photos and credits', async () => {
      const props = {
        creatorSpec: SPEC,
        attributions: [null],
        photos: [{ id: 'upload:1', url: 'https://example.org/a.jpg' }],
      };
      resolveTarget.mockResolvedValue({ ...target, props });
      const { ctx, events, run } = setup();
      const out = await run(makeEditSharepicTool(ctx), { groesse: '1:1' });
      expect(reviseCreatorSharepic).not.toHaveBeenCalled();
      expect(out.summary).toBe('Sharepic überarbeitet (1 Folie(n), Größe 1:1): Größe jetzt 1:1.');
      const [variant] = out.variants as { initialProps: Record<string, unknown> }[];
      expect(variant!.initialProps).toMatchObject({
        creatorSpec: { ...SPEC, format: 'profile-square' },
        attributions: [null],
        photos: props.photos,
        revisionOf: 'v1',
      });
      // No text was written: the vision review must not get a turn at the words.
      const complete = events.find((e) => e.type === 'sharepic_complete')!;
      expect(complete.payload).not.toHaveProperty('review');
    });

    it('refuses a size the client did not declare, without a card or a draft', async () => {
      resolveTarget.mockResolvedValue(target);
      const { ctx, events, run } = setup();
      (ctx as { state: ChatGraphState }).state.sharepicSizes = ['4:5', '3:4'];
      const out = await run(makeEditSharepicTool(ctx), { groesse: '1:1' });
      expect(out).toMatchObject({ unchanged: true });
      expect(out.error).toContain('1:1 gibt es in dieser App-Version noch nicht');
      expect(reviseCreatorSharepic).not.toHaveBeenCalled();
      expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    });

    it('refuses a size when the state declares none (resumed state: legacy pair)', async () => {
      resolveTarget.mockResolvedValue(target);
      const { ctx, events, run } = setup();
      delete (ctx as { state: { sharepicSizes?: unknown } }).state.sharepicSizes;
      const out = await run(makeEditSharepicTool(ctx), { groesse: '9:16' });
      expect(out).toMatchObject({ unchanged: true });
      expect(out.error).toContain('9:16 gibt es in dieser App-Version noch nicht');
      expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    });

    it('refuses a redraft of a sharepic whose own size the client cannot show', async () => {
      const square = { ...SPEC, format: 'profile-square' };
      resolveTarget.mockResolvedValue({ ...target, props: { creatorSpec: square } });
      const { ctx, events, run } = setup();
      (ctx as { state: ChatGraphState }).state.sharepicSizes = ['4:5', '3:4'];
      const out = await run(makeEditSharepicTool(ctx), { anweisung: 'Headline kürzer' });
      expect(out).toMatchObject({ unchanged: true });
      expect(out.error).toContain('Größe 1:1');
      expect(reviseCreatorSharepic).not.toHaveBeenCalled();
      expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    });

    it('still sets a known size on a sharepic in a size the client cannot show', async () => {
      const square = { ...SPEC, format: 'profile-square' };
      resolveTarget.mockResolvedValue({ ...target, props: { creatorSpec: square } });
      const { ctx, run } = setup();
      (ctx as { state: ChatGraphState }).state.sharepicSizes = ['4:5', '3:4'];
      const out = await run(makeEditSharepicTool(ctx), { groesse: '4:5' });
      expect(out.unchanged).toBe(false);
      expect(reviseCreatorSharepic).not.toHaveBeenCalled();
    });

    it('sets a declared size as before', async () => {
      resolveTarget.mockResolvedValue(target);
      const { ctx, run } = setup();
      const out = await run(makeEditSharepicTool(ctx), { groesse: '9:16' });
      expect(out.unchanged).toBe(false);
    });

    it('says so when the sharepic already has that size', async () => {
      resolveTarget.mockResolvedValue(target);
      const { ctx, events, run } = setup();
      const out = await run(makeEditSharepicTool(ctx), { groesse: '4:5' });
      expect(out).toMatchObject({
        unchanged: true,
        error: 'Das Sharepic hat schon die Größe 4:5.',
      });
      expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    });

    it('drafts on the resized spec when there is an instruction too', async () => {
      resolveTarget.mockResolvedValue(target);
      reviseCreatorSharepic.mockResolvedValue({
        id: 'v2',
        canvasType: 'freeform',
        initialProps: {
          creatorSpec: { ...SPEC, format: 'story-portrait', slides: [slide('Neu')] },
        },
      });
      const { ctx, run } = setup();
      const out = await run(makeEditSharepicTool(ctx), {
        anweisung: 'Headline: Neu',
        groesse: '9:16',
      });
      expect(reviseCreatorSharepic.mock.calls[0]?.[0]).toMatchObject({
        spec: { ...SPEC, format: 'story-portrait' },
      });
      expect(out.summary).toBe(
        'Sharepic überarbeitet (1 Folie(n), Größe 9:16): Größe jetzt 9:16. Überschrift jetzt „Neu“.'
      );
    });

    it('needs an instruction or a size', async () => {
      const { ctx, run } = setup();
      expect(await run(makeEditSharepicTool(ctx), {})).toHaveProperty('error');
      expect(resolveTarget).not.toHaveBeenCalled();
    });
  });

  it('refuses without a creator target (legacy template sharepic)', async () => {
    resolveTarget.mockResolvedValue(null);
    const { ctx, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'x' });
    expect(String(out.error)).toContain('Studio');
    expect(reviseCreatorSharepic).not.toHaveBeenCalled();
  });

  it('allows at most two drafts per turn', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockResolvedValue({
      id: 'v2',
      canvasType: 'freeform',
      initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] } },
    });
    const { ctx, run } = setup();
    const t = makeEditSharepicTool(ctx);
    await run(t, { anweisung: 'a' });
    await run(t, { anweisung: 'b' });
    const third = await run(t, { anweisung: 'c' });
    expect(third.error).toBeTruthy();
    expect(reviseCreatorSharepic).toHaveBeenCalledTimes(2);
  });

  it('drops a draft the loop already abandoned (timeout)', async () => {
    resolveTarget.mockResolvedValue(target);
    const controller = new AbortController();
    reviseCreatorSharepic.mockImplementation(async () => {
      controller.abort();
      return {
        id: 'v2',
        canvasType: 'freeform',
        initialProps: { creatorSpec: { ...SPEC, slides: [slide('Neu')] } },
      };
    });
    const { ctx, events, run } = setup();
    const out = await run(
      makeEditSharepicTool(ctx),
      { anweisung: 'x' },
      { abortSignal: controller.signal }
    );
    expect(out.error).toBeTruthy();
    expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
    expect((ctx as { state: ChatGraphState }).state.chatSharepicEdits).toBeUndefined();
  });

  it('turns a failed draft into an error result', async () => {
    resolveTarget.mockResolvedValue(target);
    reviseCreatorSharepic.mockRejectedValue(new DraftFailedError('kaputt'));
    const { ctx, events, run } = setup();
    const out = await run(makeEditSharepicTool(ctx), { anweisung: 'x' });
    expect(String(out.error)).toContain('Überarbeitung ist nicht gelungen');
    expect(events.some((e) => e.type === 'sharepic_complete')).toBe(false);
  });
});
