import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFriendMotion } from './useFriendMotion';

import { useAuthStore } from '@/stores/authStore';

const both = { social: true, assistenz: true };

/** Ein Element, dessen obere Kante bei `top` steht. */
function elementAt(top: number) {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top }) as DOMRect;
  return el;
}

function setup({
  on = both,
  paused = false,
  tilesTop = 100,
  groalaTop = tilesTop,
}: { on?: typeof both; paused?: boolean; tilesTop?: number; groalaTop?: number } = {}) {
  const figureRefs = {
    current: { assistenz: elementAt(groalaTop), social: elementAt(tilesTop) },
  };
  const cardRefs = { current: { keywords: elementAt(300) } };
  return renderHook(
    (props: { on: typeof both; paused: boolean }) =>
      useFriendMotion({ ...props, figureRefs, cardRefs }),
    { initialProps: { on, paused } }
  );
}

const pass = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-04T10:00:00Z'));
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // Geste alle 62,5 s
  localStorage.clear();
});
afterEach(() => {
  useAuthStore.setState({ user: null });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useFriendMotion', () => {
  it('lässt die Friends abwechselnd eine kleine Geste machen', () => {
    const { result } = setup();
    pass(62_400);
    expect(result.current.gesture).toBeNull();
    pass(200);
    const first = result.current.gesture;
    expect(first).not.toBeNull();
    pass(4_000);
    expect(result.current.gesture).toBeNull();
    pass(58_600);
    expect(result.current.gesture).not.toBeNull();
    expect(result.current.gesture?.friendId).not.toBe(first?.friendId);
  });

  it('nimmt immer denselben, wenn nur einer an ist, und nie zweimal dieselbe Geste', () => {
    const { result } = setup({ on: { social: false, assistenz: true } });
    pass(62_600);
    const first = result.current.gesture;
    pass(62_500);
    expect(first?.friendId).toBe('assistenz');
    expect(result.current.gesture?.friendId).toBe('assistenz');
    expect(result.current.gesture?.pose).not.toBe(first?.pose);
  });

  it.each([
    ['reduzierter Bewegung', () => setup(), true, false],
    ['offener Kachel', () => setup({ paused: true }), false, false],
    ['verstecktem Tab', () => setup(), false, true],
    [
      'zwei schlafenden Friends',
      () => setup({ on: { social: false, assistenz: false } }),
      false,
      false,
    ],
  ])('bleibt ruhig bei %s', (_name, start, reduced, hidden) => {
    if (reduced) {
      const real = window.matchMedia;
      vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
        ...real(query),
        matches: query.includes('reduced-motion'),
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
    }
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    const { result } = start();
    for (let i = 0; i < 600; i++) {
      pass(1_000);
      expect(result.current.gesture).toBeNull();
      expect(result.current.peek).toBeNull();
    }
  });

  it('bleibt ruhig, wenn die Person „Animationen reduzieren“ eingeschaltet hat', () => {
    useAuthStore.setState({ user: { id: 'u1', reduce_motion: true } as never });
    const { result } = setup({ tilesTop: -200 });
    for (let i = 0; i < 300; i++) {
      pass(1_000);
      expect(result.current.gesture).toBeNull();
      expect(result.current.peek).toBeNull();
    }
  });

  it('wartet nach dem Scrollen, bis vier Sekunden Ruhe ist', () => {
    const { result } = setup();
    pass(61_000);
    act(() => void window.dispatchEvent(new Event('wheel')));
    pass(3_000);
    expect(result.current.gesture).toBeNull();
    pass(12_000);
    expect(result.current.gesture).not.toBeNull();
  });

  it('lugt erst nach 200 s und nur, wenn die Kacheln oben aus dem Bild sind', () => {
    const visible = setup({ tilesTop: 100 });
    pass(600_000);
    expect(visible.result.current.peek).toBeNull();
    visible.unmount();

    const { result } = setup({ tilesTop: -400 });
    pass(199_000);
    expect(result.current.peek).toBeNull();
    pass(51_100);
    expect(result.current.peek).toEqual({ card: 'keywords', friendId: 'social', leaving: false });
    pass(3_000);
    expect(result.current.peek?.leaving).toBe(true);
    pass(260);
    expect(result.current.peek).toBeNull();
    // Die nächste erst nach weiteren 240 s.
    pass(230_000);
    expect(result.current.peek).toBeNull();
    pass(18_000);
    expect(result.current.peek).not.toBeNull();
  });

  it('lugt nicht hervor, solange die eigene Figur noch zu sehen ist', () => {
    const { result } = setup({ tilesTop: 100, groalaTop: -400 });
    pass(600_000);
    expect(result.current.peek).toBeNull();
  });

  it('geht beim Tippen sofort wieder weg', () => {
    const { result } = setup({ tilesTop: -400 });
    act(() => result.current.greet('keywords'));
    act(() => void window.dispatchEvent(new Event('keydown')));
    expect(result.current.peek?.leaving).toBe(true);
  });

  it('begrüßt einmal am Tag an der geöffneten Karte', () => {
    const { result } = setup({ tilesTop: -400 });
    act(() => result.current.greet('keywords'));
    expect(result.current.peek).toMatchObject({ card: 'keywords', friendId: 'social' });
    expect(localStorage.getItem('gruenerator:friends-begruesst')).toBe('2027-01-04');
    pass(3_000);
    pass(260);
    expect(result.current.peek).toBeNull();
    act(() => result.current.greet('keywords'));
    expect(result.current.peek).toBeNull();
  });

  it('spart sich die Begrüßung auf, solange die Kacheln zu sehen sind', () => {
    const { result } = setup({ tilesTop: 100 });
    act(() => result.current.greet('keywords'));
    expect(result.current.peek).toBeNull();
    expect(localStorage.getItem('gruenerator:friends-begruesst')).toBeNull();
  });

  it('hinterlässt keine Timer', () => {
    const { result, unmount } = setup({ tilesTop: -400 });
    act(() => result.current.greet('keywords'));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
