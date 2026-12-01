import { describe, expect, it } from 'vitest';

import { resolvePanelWidth } from './artifactPanelWidth';

describe('resolvePanelWidth', () => {
  it('opens at half the shell when the user has not dragged', () => {
    expect(resolvePanelWidth(null, 1400)).toBe(700);
  });
  it('never goes below the minimum', () => {
    expect(resolvePanelWidth(null, 700)).toBe(384);
    expect(resolvePanelWidth(200, 1400)).toBe(384);
  });
  it('keeps a user width inside the bounds', () => {
    expect(resolvePanelWidth(500, 1400)).toBe(500);
    expect(resolvePanelWidth(900, 1400)).toBe(700);
  });
});
