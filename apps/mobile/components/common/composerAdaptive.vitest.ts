import { describe, expect, it } from 'vitest';

import { composerIsExpanded, composerTrailing } from './composerAdaptive';

describe('composerIsExpanded', () => {
  it('is small only without focus, text and an open model sheet', () => {
    const rest = { focused: false, hasText: false, heldOpen: false };
    expect(composerIsExpanded(rest)).toBe(false);
    expect(composerIsExpanded({ ...rest, focused: true })).toBe(true);
    expect(composerIsExpanded({ ...rest, hasText: true })).toBe(true);
    expect(composerIsExpanded({ ...rest, heldOpen: true })).toBe(true);
  });
});

describe('composerTrailing', () => {
  it.each([
    [{ running: true, hasText: true, hasAccessory: true }, 'cancel'],
    [{ running: false, hasText: true, hasAccessory: true }, 'send'],
    [{ running: false, hasText: false, hasAccessory: true }, 'accessory'],
    [{ running: false, hasText: false, hasAccessory: false }, 'none'],
  ] as const)('%o → %s', (state, expected) => {
    expect(composerTrailing(state)).toBe(expected);
  });
});
