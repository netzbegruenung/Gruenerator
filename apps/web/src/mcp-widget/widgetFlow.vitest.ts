import { describe, expect, it, vi } from 'vitest';

import { type ComposedSharepic } from '@gruenerator/canvas-editor/composer';
import { type SharepicSpec } from '@gruenerator/contracts';

import {
  runWidgetDraft,
  widgetPhotoSrc,
  type WidgetDraft,
  type WidgetFlowDeps,
  widgetDraftSchema,
  widgetFreehandSchema,
} from './widgetFlow';

const specOf = (n: number) => ({ n }) as unknown as SharepicSpec;
const composedOf = (spec: SharepicSpec) => ({ spec }) as unknown as ComposedSharepic;

const draft: WidgetDraft = {
  spec: specOf(0),
  attributions: [null],
  brief: 'Klimaschutz jetzt',
  photoUrls: { 'wald.jpg': 'https://gruenerator.eu/api/thumbs/sharepic-photo/d2FsZC5qcGc/1?sig=x' },
  appBase: 'https://gruenerator.eu',
};

function deps<O extends Partial<WidgetFlowDeps>>(over: O = {} as O) {
  const base = {
    compose: vi.fn(
      async (spec: SharepicSpec, _attributions: unknown, _photoSrc: (ref: string) => string) =>
        composedOf(spec)
    ),
    render: vi.fn(async () => ['data:image/png;base64,AAA']),
    review: vi.fn(async () => ({ ok: true, issues: [], patch: [] })),
    applyPatch: vi.fn((spec: SharepicSpec) => specOf((spec as unknown as { n: number }).n + 1)),
    mint: vi.fn(async (spec: SharepicSpec) => ({
      canvasType: 'freeform',
      initialProps: { creatorSpec: spec },
      format: null,
      title: null,
    })),
  };
  return { ...base, ...over } satisfies WidgetFlowDeps;
}

describe('widgetFreehandSchema', () => {
  it('reads a free draft and not a kit draft', () => {
    const free = { gestaltung: 'frei', entwurf: 'sharepic-draft:x', appBase: 'https://app.test' };
    expect(widgetFreehandSchema.safeParse(free).success).toBe(true);
    expect(widgetFreehandSchema.safeParse({ spec: {}, entwurf: 'x' }).success).toBe(false);
    expect(widgetDraftSchema.safeParse(free).success).toBe(false);
  });
});

describe('widgetPhotoSrc', () => {
  it('maps a signed ref to its url and an unsigned one to no photo', () => {
    const src = widgetPhotoSrc(draft.photoUrls);
    expect(src('wald.jpg')).toBe(draft.photoUrls['wald.jpg']);
    expect(src('/api/image-picker/stock-image/x.jpg')).toBe('');
  });
});

describe('runWidgetDraft', () => {
  it('composes with the signed photo urls', async () => {
    const d = deps();
    await runWidgetDraft(draft, d);
    const photoSrc = d.compose.mock.calls[0]![2];
    expect(photoSrc('wald.jpg')).toBe(draft.photoUrls['wald.jpg']);
    expect(photoSrc('unbekannt.jpg')).toBe('');
  });

  it('applies the review patch and mints the revised spec', async () => {
    const d = deps({
      review: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, issues: ['Text zu klein'], patch: [] })
        .mockResolvedValue({ ok: true, issues: [], patch: [] }),
    });
    const out = await runWidgetDraft(draft, d);
    expect(d.applyPatch).toHaveBeenCalledTimes(1);
    expect(out?.spec).toEqual(specOf(1));
    expect(out?.hinweise).toEqual(['Text zu klein']);
    expect(d.mint).toHaveBeenCalledWith(specOf(1), draft.attributions);
    expect(out?.mintBody.initialProps).toEqual({ creatorSpec: specOf(1) });
  });

  it('keeps the draft when the review cannot run', async () => {
    const d = deps({ review: vi.fn(async () => null) });
    const out = await runWidgetDraft(draft, d);
    expect(out?.spec).toEqual(specOf(0));
    expect(d.applyPatch).not.toHaveBeenCalled();
  });

  it('returns null when nothing could be rendered', async () => {
    const d = deps({ render: vi.fn(async () => null) });
    expect(await runWidgetDraft(draft, d)).toBeNull();
    expect(d.mint).not.toHaveBeenCalled();
  });
});
