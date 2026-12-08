import { describe, expect, it } from '@jest/globals';

import { chatType } from '../../theme';

import { composerInputStyle } from './ComposerShell';

const LINE = Number(chatType.chatBody.lineHeight);

describe('composerInputStyle', () => {
  // iOS scales the line height with the system text size. A cap in unscaled points
  // held two lines at 200 %, and the placeholder lost its second line (#6271).
  it.each([1, 2, 3.1])('keeps room for four bar lines at text scale %s', (fontScale) => {
    const { maxHeight } = composerInputStyle('bar', fontScale);
    expect(maxHeight).toBeGreaterThanOrEqual(LINE * fontScale * 4);
  });

  it.each([1, 2, 3.1])('keeps room for five card lines at text scale %s', (fontScale) => {
    const { maxHeight } = composerInputStyle('card', fontScale);
    expect(maxHeight).toBeGreaterThanOrEqual(LINE * fontScale * 5);
  });
});
