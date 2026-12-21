import { describe, expect, it } from 'vitest';

import { transferPercent } from './transferProgress';

describe('transferPercent', () => {
  it('handles plain numbers', () => {
    expect(transferPercent(25, 100)).toBe(25);
  });

  it('handles BigInt values from the iOS native uploader (GlitchTip #746)', () => {
    expect(transferPercent(BigInt(50), BigInt(200))).toBe(25);
  });

  it('returns null for an unknown total', () => {
    expect(transferPercent(BigInt(10), BigInt(0))).toBeNull();
    expect(transferPercent(10, -1)).toBeNull();
  });

  it('caps at 100', () => {
    expect(transferPercent(120, 100)).toBe(100);
  });
});
