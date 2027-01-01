import { describe, expect, it, jest } from '@jest/globals';

import { chatType } from '../../theme';

import { composerInputStyle } from './ComposerShell';

// The worklets runtime does not load under jest.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: {},
  Easing: { bezier: () => undefined },
}));
jest.mock('react-native-keyboard-controller', () => ({ useKeyboardHandler: () => {} }));
jest.mock('react-native-worklets', () => ({ scheduleOnUI: () => {} }));

const LINE = Number(chatType.chatBody.lineHeight);

describe('composerInputStyle', () => {
  // iOS scales the line height with the system text size. A cap in unscaled points
  // held two lines at 200 %, and the placeholder lost its second line (#6271).
  it.each([1, 2, 3.1])('keeps room for four bar lines at text scale %s', (fontScale) => {
    for (const variant of ['bar', 'adaptive'] as const) {
      const { maxHeight } = composerInputStyle(variant, fontScale);
      expect(maxHeight).toBeGreaterThanOrEqual(LINE * fontScale * 4);
    }
  });

  it.each([1, 2, 3.1])('keeps room for five card lines at text scale %s', (fontScale) => {
    const { maxHeight } = composerInputStyle('card', fontScale);
    expect(maxHeight).toBeGreaterThanOrEqual(LINE * fontScale * 5);
  });
});
