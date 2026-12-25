import { beforeEach, describe, expect, it } from 'vitest';

import { useSharepicLiveStore } from './sharepicLiveStore';

const ORIGINAL = {
  variantId: 'v1',
  canvasId: null,
  canvasType: 'freeform' as const,
  initialProps: { creatorSpec: { slides: [] } },
  label: 'Sharepic',
};

describe('sharepicLiveStore.followRevision', () => {
  beforeEach(() => {
    useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
  });

  it('zieht den Sharepic-Modus auf die Revision der offenen Karte nach', () => {
    useSharepicLiveStore.getState().setActiveVariant(ORIGINAL);
    useSharepicLiveStore.getState().followRevision([
      {
        id: 'v2',
        canvasType: 'freeform',
        initialProps: { creatorSpec: { slides: [] }, revisionOf: 'v1' },
        label: 'Überarbeitet',
        pages: [{ a: 1 }],
      },
    ]);
    expect(useSharepicLiveStore.getState().activeVariant).toEqual({
      variantId: 'v2',
      canvasId: null,
      canvasType: 'freeform',
      initialProps: { creatorSpec: { slides: [] }, revisionOf: 'v1' },
      label: 'Überarbeitet',
      pages: [{ a: 1 }],
    });
  });

  it('lässt den Modus bei einem fremden oder neuen Sharepic stehen', () => {
    useSharepicLiveStore.getState().setActiveVariant(ORIGINAL);
    useSharepicLiveStore.getState().followRevision([
      { id: 'v9', canvasType: 'freeform', initialProps: { revisionOf: 'other' } },
      { id: 'v8', canvasType: 'freeform', initialProps: {} },
    ]);
    expect(useSharepicLiveStore.getState().activeVariant?.variantId).toBe('v1');
  });

  it('tut ohne offenen Modus nichts', () => {
    useSharepicLiveStore
      .getState()
      .followRevision([{ id: 'v2', canvasType: 'freeform', initialProps: { revisionOf: 'v1' } }]);
    expect(useSharepicLiveStore.getState().activeVariant).toBeNull();
  });
});

describe('sharepicLiveStore.markedRegion', () => {
  const region = { page: 0, x: 0.1, y: 0.1, w: 0.4, h: 0.4 };

  beforeEach(() => {
    useSharepicLiveStore.setState({ entries: {}, activeVariant: null, markedRegion: null });
  });

  it('wird beim Wechsel auf eine andere Variante geleert, nicht bei derselben', () => {
    const s = useSharepicLiveStore.getState();
    s.setActiveVariant(ORIGINAL);
    s.setMarkedRegion(region);
    s.setActiveVariant({ ...ORIGINAL });
    expect(useSharepicLiveStore.getState().markedRegion).toEqual(region);
    s.setActiveVariant({ ...ORIGINAL, variantId: 'v2' });
    expect(useSharepicLiveStore.getState().markedRegion).toBeNull();
  });
});
