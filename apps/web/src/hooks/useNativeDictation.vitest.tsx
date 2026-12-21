import { HOST_CAPABILITIES_GLOBAL, HOST_CAPABILITY_PAGE_DICTATION } from '@gruenerator/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNativeDictation } from './useNativeDictation';

vi.mock('../utils/platform', () => ({ isEmbedded: () => true }));

const win = window as unknown as Record<string, unknown>;
let posted: unknown[];

function fromHost(message: unknown) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });
}

describe('useNativeDictation', () => {
  beforeEach(() => {
    posted = [];
    win.ReactNativeWebView = { postMessage: (m: string) => posted.push(JSON.parse(m)) };
    win[HOST_CAPABILITIES_GLOBAL] = [HOST_CAPABILITY_PAGE_DICTATION];
  });

  afterEach(() => {
    delete win.ReactNativeWebView;
    delete win[HOST_CAPABILITIES_GLOBAL];
  });

  it('is null for a host that does not dictate for the page', () => {
    win[HOST_CAPABILITIES_GLOBAL] = [];
    const { result } = renderHook(() => useNativeDictation(vi.fn()));
    expect(result.current).toBeNull();
  });

  it('is null while there is nothing to write into', () => {
    const { result } = renderHook(() => useNativeDictation(null));
    expect(result.current).toBeNull();
  });

  it('asks the host to dictate, follows its state and inserts the text', () => {
    const onInsertText = vi.fn();
    const { result } = renderHook(() => useNativeDictation(onInsertText));
    expect(result.current?.listening).toBe(false);

    act(() => result.current?.toggle());
    expect(posted).toEqual([{ type: 'DICTATE_TOGGLE' }]);

    fromHost({ type: 'DICTATION_STATE', listening: true });
    expect(result.current?.listening).toBe(true);
    fromHost({ type: 'EDITOR_INSERT_TEXT', text: 'Hallo ' });
    expect(onInsertText).toHaveBeenCalledWith('Hallo ');
    fromHost({ type: 'DICTATION_STATE', listening: false });
    expect(result.current?.listening).toBe(false);
  });
});
