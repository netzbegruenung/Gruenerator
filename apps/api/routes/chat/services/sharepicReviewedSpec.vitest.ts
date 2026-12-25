import { type SharepicSpec } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query,
    transaction: async <T>(cb: (client: unknown) => Promise<T>) =>
      cb({
        query: async (sql: string, params?: unknown[]) => ({ rows: await query(sql, params) }),
      }),
  }),
}));
vi.mock('sharp', () => ({ default: () => ({}) }));
const bridgeConfirmedAltToCanvas = vi.hoisted(() => vi.fn());
vi.mock('./sharepicAltBridge.js', () => ({ bridgeConfirmedAltToCanvas }));
const canvasCanFollowVariant = vi.hoisted(() => vi.fn());
vi.mock('./sharepicCanvasFollow.js', () => ({ canvasCanFollowVariant }));
const applyDeckChanges = vi.hoisted(() => vi.fn());
vi.mock('../../../services/canvas/canvasStateService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  applyDeckChanges,
}));
const updateCanvas = vi.hoisted(() => vi.fn());
const formatChangeCrossesCategory = vi.hoisted(() => vi.fn());
vi.mock('../../../services/canvas/canvasRepository.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  updateCanvas,
  formatChangeCrossesCategory,
}));
const insertCanvasVersion = vi.hoisted(() => vi.fn());
vi.mock('../../../services/canvas/canvasVersionRepository.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  insertCanvasVersion,
}));

import {
  applyCreatorQuickEdit,
  catchUpStaleCanvas,
  saveConfirmedAltText,
  saveReviewedCreatorSpec,
} from './sharepicEditService.js';

const slide = (lines: string[]): SharepicSpec['slides'][number] => ({
  background: { kind: 'farbe', color: 'tanne' },
  position: 'mitte',
  align: 'links',
  items: [{ type: 'headline', lines }],
  logo: false,
});
const DRAFT: SharepicSpec = { locale: 'de-DE', slides: [slide(['Ein viel zu langer Satz'])] };
const REVIEWED: SharepicSpec = { locale: 'de-DE', slides: [slide(['Bus für alle'])] };

function messageWith(variant: Record<string, unknown>) {
  return {
    id: 'm1',
    tool_results: {
      toolCalls: [{ toolName: 'sharepic', result: { variants: [variant] } }],
    },
  };
}

const VARIANT = {
  id: 'v1',
  canvasType: 'freeform',
  initialProps: { creatorSpec: DRAFT, attributions: [null] },
  label: 'Sharepic',
};

/** A stamped canvas; the liveness lookup reports it as not in the trash. */
const CANVAS = '0c1c0c1c-0000-4000-8000-00000000c001';

/**
 * First query lists the thread's messages, the second reads the one to update.
 * Canvas liveness lookups answer on the side: the stamped canvas is live unless
 * `canvasLive` says it is in the trash.
 */
function rows(
  variant: Record<string, unknown>,
  reads = 2,
  { canvasLive = true, bound = null as string | null } = {}
) {
  const row = messageWith(variant);
  let left = reads;
  query.mockImplementation(async (sql: string, params?: unknown[]) => {
    if (String(sql).includes('FROM collaborative_documents')) {
      return canvasLive ? (params![0] as string[]).map((id) => ({ id })) : [];
    }
    if (String(sql).includes('FROM chat_thread_canvases')) {
      return bound ? [{ canvas_id: bound }] : [];
    }
    return left-- > 0 ? [row] : [];
  });
}

function written(): { toolCalls: Array<{ result: { variants: Array<Record<string, unknown>> } }> } {
  const update = query.mock.calls.find(([sql]) => String(sql).startsWith('UPDATE'));
  return JSON.parse(String(update![1][1])) as ReturnType<typeof written>;
}

beforeEach(() => {
  query.mockReset();
  canvasCanFollowVariant.mockReset().mockResolvedValue(false);
  applyDeckChanges.mockReset();
  updateCanvas.mockReset();
  formatChangeCrossesCategory.mockReset().mockResolvedValue(false);
  insertCanvasVersion.mockReset().mockResolvedValue(2);
});

describe('saveReviewedCreatorSpec', () => {
  it('replaces the spec of the persisted variant', async () => {
    rows(VARIANT);
    expect(await saveReviewedCreatorSpec('t1', 'v1', REVIEWED)).toBe('saved');
    const variant = written().toolCalls[0]!.result.variants[0]!;
    expect(variant.initialProps).toEqual({ creatorSpec: REVIEWED, attributions: [null] });
    expect(variant.altText).toBe('Bus für alle');
    expect(variant.pages).toBeUndefined();
  });

  it('gives a carousel one page per slide', async () => {
    const carousel = { ...REVIEWED, slides: [slide(['Eins']), slide(['Zwei'])] };
    rows({
      ...VARIANT,
      initialProps: { creatorSpec: { ...DRAFT, slides: carousel.slides }, attributions: [] },
    });
    expect(await saveReviewedCreatorSpec('t1', 'v1', carousel)).toBe('saved');
    const pages = written().toolCalls[0]!.result.variants[0]!.pages as Array<{ slide: number }>;
    expect(pages.map((p) => p.slide)).toEqual([0, 1]);
  });

  it('leaves a variant that is already a canvas alone', async () => {
    rows({ ...VARIANT, canvasId: CANVAS });
    expect(await saveReviewedCreatorSpec('t1', 'v1', REVIEWED)).toBe('minted');
    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('UPDATE'))).toBe(false);
  });

  it('treats a variant whose canvas is in the trash as a variant again', async () => {
    rows({ ...VARIANT, canvasId: CANVAS }, 2, { canvasLive: false });
    expect(await saveReviewedCreatorSpec('t1', 'v1', REVIEWED)).toBe('saved');
  });

  it('refuses a correction that changes the design', async () => {
    rows(VARIANT);
    expect(await saveReviewedCreatorSpec('t1', 'v1', { ...REVIEWED, locale: 'de-AT' })).toBe(
      'design_changed'
    );
  });

  it('says not_found before the turn is persisted', async () => {
    query.mockResolvedValue([]);
    expect(await saveReviewedCreatorSpec('t1', 'v1', REVIEWED)).toBe('not_found');
  });
});

describe('saveConfirmedAltText (#6269)', () => {
  it('keeps the confirmed text on the persisted variant, per version and slide', async () => {
    rows({ ...VARIANT, confirmedAlts: { '0:0': 'Alt' } });
    expect(
      await saveConfirmedAltText('t1', 'v1', { version: 2, slide: 1, text: 'Neu' }, 'u1')
    ).toBe('saved');
    expect(written().toolCalls[0]!.result.variants[0]!.confirmedAlts).toEqual({
      '0:0': 'Alt',
      '2:1': 'Neu',
    });
  });

  it('keys the minted image (version 0) as version 1, like the canvas does (#6409)', async () => {
    rows({ ...VARIANT });
    await saveConfirmedAltText('t1', 'v1', { version: 0, slide: 0, text: 'Mint' }, 'u1');
    expect(written().toolCalls[0]!.result.variants[0]!.confirmedAlts).toEqual({ '1:0': 'Mint' });
  });

  it('says not_found for a variant that is not persisted', async () => {
    query.mockResolvedValue([]);
    expect(await saveConfirmedAltText('t1', 'v1', { version: 0, slide: 0, text: 'x' }, 'u1')).toBe(
      'not_found'
    );
  });

  it('hands the text to the canvas of a minted variant (#6405)', async () => {
    bridgeConfirmedAltToCanvas.mockReset().mockResolvedValue('written');
    rows({ ...VARIANT, canvasType: 'dreizeilen', canvasId: CANVAS });
    await saveConfirmedAltText('t1', 'v1', { version: 0, slide: 0, text: 'Ein Radweg' }, 'u1');
    expect(bridgeConfirmedAltToCanvas).toHaveBeenCalledWith({
      canvasId: CANVAS,
      canvasType: 'dreizeilen',
      userId: 'u1',
      version: 0,
      slide: 0,
      text: 'Ein Radweg',
    });
  });

  it('still saves the text on the variant when the canvas write fails', async () => {
    bridgeConfirmedAltToCanvas.mockReset().mockRejectedValue(new Error('hocuspocus down'));
    rows({ ...VARIANT, canvasId: CANVAS });
    expect(
      await saveConfirmedAltText('t1', 'v1', { version: 0, slide: 0, text: 'Alt' }, 'u1')
    ).toBe('saved');
  });

  it('drops the confirmed texts when the spec is replaced', async () => {
    rows({ ...VARIANT, confirmedAlts: { '0:0': 'Alt' } });
    await saveReviewedCreatorSpec('t1', 'v1', REVIEWED);
    expect(written().toolCalls[0]!.result.variants[0]!.confirmedAlts).toBeUndefined();
  });
});

describe('applyCreatorQuickEdit', () => {
  const photo = {
    filename: 'jane-abc-unsplash.jpg',
    attribution: { photographer: 'Jane', profileUrl: 'https://p', photoUrl: 'https://u' },
  };

  it('puts the typed text into the spec and saves it like a reviewed spec', async () => {
    rows(VARIANT, 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', {
      texts: [{ item: 0, text: 'Bus für alle' }],
    });
    expect(out).toMatchObject({ ok: true, editorChangesDropped: false });
    const props = written().toolCalls[0]!.result.variants[0]!.initialProps as {
      creatorSpec: SharepicSpec;
    };
    expect(props.creatorSpec.slides[0]!.items[0]).toEqual({
      type: 'headline',
      lines: ['Bus für alle'],
    });
  });

  it('resolves the background query on the server and stores the credit', async () => {
    rows(VARIANT, 3);
    const resolve = vi.fn().mockResolvedValue(photo);
    const out = await applyCreatorQuickEdit(
      't1',
      'v1',
      'u1',
      { background: { query: 'Windrad' } },
      resolve
    );
    expect(resolve).toHaveBeenCalledWith('Windrad', null);
    expect(out.ok).toBe(true);
    const props = written().toolCalls[0]!.result.variants[0]!.initialProps as {
      creatorSpec: SharepicSpec;
      attributions: unknown[];
    };
    expect(props.creatorSpec.slides[0]!.background).toMatchObject({
      kind: 'foto',
      filename: 'jane-abc-unsplash.jpg',
    });
    expect(props.attributions).toEqual([photo.attribution]);
  });

  it('asks for a photo other than the one already on the slide', async () => {
    const onPhoto: SharepicSpec = {
      locale: 'de-DE',
      slides: [
        {
          ...slide(['Bus für alle']),
          background: { kind: 'foto', filename: 'old-unsplash.jpg', textSeite: 'unten' },
        },
      ],
    };
    rows({ ...VARIANT, initialProps: { creatorSpec: onPhoto, attributions: [null] } }, 3);
    const resolve = vi.fn().mockResolvedValue(photo);
    await applyCreatorQuickEdit('t1', 'v1', 'u1', { background: { query: 'Radweg' } }, resolve);
    expect(resolve).toHaveBeenCalledWith('Radweg', 'old-unsplash.jpg');
  });

  it('rejects an item that takes no text and writes nothing', async () => {
    rows(VARIANT, 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', { texts: [{ item: 7, text: 'x' }] });
    expect(out).toMatchObject({ ok: false, reason: 'unprocessable' });
    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('UPDATE'))).toBe(false);
  });

  it('does not look for a photo when the background cannot be swapped', async () => {
    const vorlage = {
      ...VARIANT,
      initialProps: {
        attributions: [null],
        creatorSpec: {
          ...DRAFT,
          slides: [
            {
              ...slide(['A']),
              background: { kind: 'foto', filename: 'vorlage:x.jpg', textSeite: 'unten' },
            },
          ],
        },
      },
    };
    rows(vorlage, 3);
    const resolve = vi.fn();
    const out = await applyCreatorQuickEdit(
      't1',
      'v1',
      'u1',
      { background: { query: 'Windrad' } },
      resolve
    );
    expect(out).toMatchObject({ ok: false, reason: 'unprocessable' });
    expect(resolve).not.toHaveBeenCalled();
  });

  it('says so when no photo was found', async () => {
    rows(VARIANT, 3);
    const out = await applyCreatorQuickEdit(
      't1',
      'v1',
      'u1',
      { background: { query: 'xyzzy' } },
      vi.fn().mockResolvedValue(null)
    );
    expect(out).toMatchObject({ ok: false, reason: 'unprocessable' });
  });

  // #6572: the canvas every chat sharepic is saved as follows the edit while the editor left it alone.
  it('keeps a canvas the editor did not change and marks it as behind', async () => {
    canvasCanFollowVariant.mockResolvedValue(true);
    rows({ ...VARIANT, canvasId: CANVAS }, 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', {
      texts: [{ item: 0, text: 'Neu' }],
    });
    expect(canvasCanFollowVariant).toHaveBeenCalledWith(CANVAS, 'u1');
    expect(out).toMatchObject({ ok: true, editorChangesDropped: false, followingCanvasId: CANVAS });
    const variant = written().toolCalls[0]!.result.variants[0]!;
    expect(variant.canvasId).toBe(CANVAS);
    expect(variant.canvasStale).toBe(true);
    expect(
      (variant.initialProps as { editorChangesDropped?: true }).editorChangesDropped
    ).toBeUndefined();
    expect(
      query.mock.calls.some(([sql]) => String(sql).startsWith('DELETE FROM chat_thread_canvases'))
    ).toBe(false);
  });

  // The save after the turn binds the canvas without stamping it on the variant.
  it('finds the canvas through the thread binding when the variant carries no stamp', async () => {
    canvasCanFollowVariant.mockResolvedValue(true);
    rows(structuredClone(VARIANT), 3, { bound: CANVAS });
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', { size: '9:16' });
    expect(out).toMatchObject({ ok: true, editorChangesDropped: false, followingCanvasId: CANVAS });
    expect(written().toolCalls[0]!.result.variants[0]!.canvasStale).toBe(true);
  });

  it('unbinds a bound canvas the editor changed, though the variant carries no stamp', async () => {
    rows(structuredClone(VARIANT), 3, { bound: CANVAS });
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', { size: '9:16' });
    expect(out).toMatchObject({ ok: true, editorChangesDropped: true, followingCanvasId: null });
    expect(
      query.mock.calls.some(([sql]) => String(sql).startsWith('DELETE FROM chat_thread_canvases'))
    ).toBe(true);
  });

  it('lets go of a canvas the editor changed, and says so', async () => {
    rows({ ...VARIANT, canvasId: CANVAS }, 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', {
      texts: [{ item: 0, text: 'Neu' }],
    });
    expect(out).toMatchObject({ ok: true, editorChangesDropped: true });
    const variant = written().toolCalls[0]!.result.variants[0]!;
    expect(variant.canvasId).toBeUndefined();
    expect((variant.initialProps as { editorChangesDropped?: true }).editorChangesDropped).toBe(
      true
    );
    expect(
      query.mock.calls.some(([sql]) => String(sql).startsWith('DELETE FROM chat_thread_canvases'))
    ).toBe(true);
  });

  // #6220: the panel's size switch sets the format on the same variant, no redraft.
  it('sets another size on the saved spec and keeps texts and design', async () => {
    const variant = structuredClone(VARIANT);
    const before = structuredClone(variant.initialProps.creatorSpec);
    rows(variant, 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', { size: '9:16' });
    expect(out).toMatchObject({ ok: true });
    const props = written().toolCalls[0]!.result.variants[0]!.initialProps as {
      creatorSpec: SharepicSpec;
    };
    expect(props.creatorSpec).toEqual({ ...before, format: 'story-portrait' });
  });

  it('says so when the sharepic already has the size, and writes nothing', async () => {
    rows(structuredClone(VARIANT), 3);
    const out = await applyCreatorQuickEdit('t1', 'v1', 'u1', { size: '4:5' });
    expect(out).toEqual({
      ok: false,
      reason: 'unprocessable',
      message: 'Das Sharepic hat schon die Größe 4:5.',
    });
    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('UPDATE'))).toBe(false);
  });

  it('says not_found before the turn is persisted', async () => {
    query.mockResolvedValue([]);
    expect(
      await applyCreatorQuickEdit('t1', 'v1', 'u1', { texts: [{ item: 0, text: 'x' }] })
    ).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });
});

describe('catchUpStaleCanvas', () => {
  const composed = { pages: [{ configId: 'freeform', state: { elements: [] } }] };
  const args = {
    threadId: 't1',
    variantId: 'v1',
    canvasId: CANVAS,
    userId: 'u1',
    initialProps: composed,
    format: 'story-portrait',
  };

  it('rewrites a canvas a quick edit left behind, as one more version', async () => {
    canvasCanFollowVariant.mockResolvedValue(true);
    rows({ ...VARIANT, canvasId: CANVAS, canvasStale: true }, 3);
    await catchUpStaleCanvas(args);
    const pages = [{ id: 'seed-0', configId: 'freeform', state: { elements: [] } }];
    expect(applyDeckChanges).toHaveBeenCalledWith(CANVAS, {
      seedPages: pages,
      replacePages: pages,
      newPages: pages,
      format: 'story-portrait',
    });
    expect(updateCanvas).toHaveBeenCalledWith(CANVAS, 'u1', { format: 'story-portrait' });
    expect(insertCanvasVersion).toHaveBeenCalledWith(
      expect.objectContaining({ canvasId: CANVAS, origin: 'chat-edit', state: { pages } })
    );
    expect(written().toolCalls[0]!.result.variants[0]!.canvasStale).toBeUndefined();
  });

  it('leaves a canvas the editor changed meanwhile, and stops trying', async () => {
    rows({ ...VARIANT, canvasId: CANVAS, canvasStale: true }, 3);
    await catchUpStaleCanvas(args);
    expect(applyDeckChanges).not.toHaveBeenCalled();
    expect(written().toolCalls[0]!.result.variants[0]!.canvasStale).toBeUndefined();
  });

  it('does nothing for a canvas that is not behind', async () => {
    rows({ ...VARIANT, canvasId: CANVAS }, 3);
    await catchUpStaleCanvas(args);
    expect(canvasCanFollowVariant).not.toHaveBeenCalled();
    expect(applyDeckChanges).not.toHaveBeenCalled();
  });
});
