import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { seededDoc, setFieldValue } from './testFixtures';
import { usePdfEdits } from './usePdfEdits';

describe('usePdfEdits', () => {
  it('returns null for a doc that is not seeded yet', () => {
    const { result } = renderHook(() => usePdfEdits(new Y.Doc()));
    expect(result.current).toBeNull();
  });

  it('re-renders with the new state after a remote update, same reference otherwise', () => {
    const doc = seededDoc();
    const { result, rerender } = renderHook(() => usePdfEdits(doc));
    const first = result.current;
    expect(first?.pages).toHaveLength(1);
    rerender();
    expect(result.current).toBe(first);

    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc));
    setFieldValue(remote, 'Remote');
    act(() => {
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote));
    });
    expect(result.current).not.toBe(first);
    expect(result.current?.fieldStates['f1']?.value).toBe('Remote');
  });
});
