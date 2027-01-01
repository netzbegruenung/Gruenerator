// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { altTextKey, useConfirmedAltText } from './sharepicAltStore';

describe('alt text key (#6409)', () => {
  it('treats version 0 (not yet seen) and the mint version 1 as the same image', () => {
    expect(altTextKey(0, 0)).toBe('1:0');
    expect(altTextKey(1, 0)).toBe('1:0');
    expect(altTextKey(3, 2)).toBe('3:2');
  });

  it('finds a text confirmed before any edit after the head version is known', () => {
    const saved = { '1:0': 'Neu' };
    const { result } = renderHook(() => useConfirmedAltText('v1', saved, altTextKey(1, 0)));
    expect(result.current).toBe('Neu');
  });

  it('still reads rows persisted under the old 0:<slide> key', () => {
    const saved = { '0:0': 'Alt', '0:2': 'Folie' };
    const a = renderHook(() => useConfirmedAltText('v1', saved, altTextKey(1, 0)));
    const b = renderHook(() => useConfirmedAltText('v1', saved, altTextKey(0, 2)));
    expect(a.result.current).toBe('Alt');
    expect(b.result.current).toBe('Folie');
  });

  it('prefers the normalized key over a legacy one', () => {
    const saved = { '0:0': 'Alt', '1:0': 'Neu' };
    const { result } = renderHook(() => useConfirmedAltText('v1', saved, altTextKey(1, 0)));
    expect(result.current).toBe('Neu');
  });
});
