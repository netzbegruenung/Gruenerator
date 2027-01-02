import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { useFriendStage } from './useFriendStage';

let mockStill = false;
let mockActive = true;
jest.mock('../../hooks/useAccessibilityPreferences', () => ({ useReduceMotion: () => mockStill }));
jest.mock('../../hooks/useScreenActive', () => ({ useScreenActive: () => mockActive }));
let mockGreeted: string | null = null;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: () => Promise.resolve(mockGreeted),
    setItem: (_key: string, value: string) => {
      mockGreeted = value;
      return Promise.resolve();
    },
  },
}));

const BOTH = { assistenz: true, social: true };
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  jest.useFakeTimers();
  mockStill = false;
  mockActive = true;
  mockGreeted = null;
});
afterEach(() => {
  jest.useRealTimers();
});

async function stage(on = BOTH) {
  const { result } = await renderHook(() => useFriendStage(on));
  await act(() => {
    result.current.see('assistenz', true);
    result.current.see('social', true);
  });
  return result;
}

describe('useFriendStage', () => {
  it('waves once a day when the page opens', async () => {
    const first = await stage();
    await wait(1000);
    expect(first.current.gesture).toEqual({ friendId: 'assistenz', pose: 'winkt' });
    await wait(2200);
    expect(first.current.gesture).toBeNull();

    const second = await stage();
    await wait(1000);
    expect(second.current.gesture).toBeNull();
  });

  it('lets the friends move in turns, and never one whose messages are off', async () => {
    const both = await stage();
    await wait(36_000);
    const before = both.current.gesture?.friendId;
    await wait(36_000);
    // Whoever moved last, the other one is next.
    expect([before, both.current.gesture?.friendId]).not.toEqual(['assistenz', 'assistenz']);

    const soli = await stage({ assistenz: false, social: true });
    for (let i = 0; i < 12; i++) {
      await wait(3_000);
      expect(soli.current.gesture?.friendId).not.toBe('assistenz');
    }
  });

  it.each([
    ['with reduced motion', () => (mockStill = true)],
    ['while the page is not in front', () => (mockActive = false)],
  ])('stays still %s, but still answers a tap', async (_name, prepare) => {
    prepare();
    const result = await stage();
    for (let i = 0; i < 25; i++) {
      await wait(2_000);
      expect(result.current.gesture).toBeNull();
    }
    await act(() => result.current.play('social', 'winkt'));
    expect(result.current.gesture?.pose).toBe('winkt');
  });
});
