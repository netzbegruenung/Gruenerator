import { type SiteContentDraft } from '@gruenerator/contracts';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DWELL_MS,
  insertedDraft,
  picturesChosen,
  reachedIndex,
  sampleDraft,
  useRevealPace,
} from './revealDraft';

describe('sampleDraft', () => {
  it('is a fixed sample with stock pictures for topics and calls to action', () => {
    const sample = sampleDraft('Anna Beispiel');
    expect(sample.hero?.heading).toBe('Anna Beispiel');
    expect(sampleDraft(null).hero?.heading).toBe('Dein Name');
    expect(sample.themes).toHaveLength(3);
    for (const theme of [...(sample.themes ?? []), ...(sample.actions ?? [])]) {
      expect(theme.imageUrl).toMatch(/^\/api\/image-picker\/stock-image\/.+\.jpg$/);
    }
  });
});

describe('insertedDraft', () => {
  it('holds only the blocks up to the last one added', () => {
    const model: SiteContentDraft = {
      hero: { heading: 'Lena' },
      about: { content: 'x' },
      themes: [{ title: 'Radwege' }],
    };
    expect(Object.keys(insertedDraft(model, 1))).toEqual(['hero', 'about']);
    expect(insertedDraft(null, 3)).toEqual({});
    expect(reachedIndex(model)).toBe(3);
    expect(reachedIndex(null)).toBe(-1);
  });
});

describe('picturesChosen', () => {
  it('waits for every picture of a section', () => {
    expect(picturesChosen({ about: { content: 'x' } }, 'about')).toBe(true);
    expect(picturesChosen({ themes: [{ imageUrl: 'a' }, { imageUrl: '' }] }, 'themes')).toBe(false);
    expect(picturesChosen({ themes: [{ imageUrl: 'a' }, { imageUrl: 'b' }] }, 'themes')).toBe(true);
    expect(picturesChosen({ contact: {} }, 'contact')).toBe(false);
  });
});

describe('useRevealPace', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  type Props = { model: SiteContentDraft | null; textDone: boolean; complete: boolean };
  const pace = (initialProps: Props) =>
    renderHook((p: Props) => useRevealPace(p.model, { ...p, active: true }), { initialProps });
  const tick = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  const hero = { hero: { heading: 'Lena' } };
  const toAbout = { ...hero, about: { content: 'x' } };

  it('adds a block only once the model has moved past it', () => {
    const { result, rerender } = pace({ model: hero, textDone: false, complete: false });
    tick(DWELL_MS * 2);
    expect(result.current.inserted).toBe(-1);
    rerender({ model: toAbout, textDone: false, complete: false });
    tick(0);
    expect(result.current.inserted).toBe(0);
  });

  it('holds a block with pictures until they are chosen', () => {
    const model: SiteContentDraft = { ...toAbout, themes: [{ title: 'R', imageUrl: '' }] };
    const { result, rerender } = pace({ model, textDone: true, complete: false });
    tick(0);
    tick(DWELL_MS);
    expect(result.current.inserted).toBe(1);
    tick(DWELL_MS * 3);
    expect(result.current.inserted).toBe(1);
    rerender({
      model: { ...model, themes: [{ title: 'R', imageUrl: 'p' }] },
      textDone: true,
      complete: false,
    });
    tick(0);
    // hero_image is missing: the topics come right after "Über mich".
    expect(result.current.inserted).toBe(3);
  });

  it('paces a finished run block by block and then is caught up', () => {
    const full: SiteContentDraft = {
      ...toAbout,
      actions: [],
      contact: { backgroundImageUrl: 'p' },
    };
    const { result } = pace({ model: full, textDone: true, complete: true });
    expect(result.current.caughtUp).toBe(false);
    tick(0);
    expect(result.current.inserted).toBe(0);
    tick(DWELL_MS - 1);
    expect(result.current.inserted).toBe(0);
    tick(1);
    expect(result.current.inserted).toBe(1);
    tick(DWELL_MS);
    tick(DWELL_MS);
    expect(result.current.inserted).toBe(5);
    // The last block gets its time as well.
    expect(result.current.caughtUp).toBe(false);
    tick(DWELL_MS);
    expect(result.current.caughtUp).toBe(true);
  });

  it('is caught up at once when there is nothing to show', () => {
    const { result } = pace({ model: null, textDone: true, complete: true });
    expect(result.current.caughtUp).toBe(true);
  });
});
