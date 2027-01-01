import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useProjekteTour } from './useProjekteTour';

const account = vi.hoisted(() => ({ value: undefined as boolean | undefined, isLoaded: true }));
const save = vi.hoisted(() => vi.fn());
const start = vi.hoisted(() => vi.fn());
vi.mock('../user-defaults/userDefaultsQueries', () => ({
  useUserDefault: () => account,
  useSetUserDefault: () => ({ mutate: save }),
}));
vi.mock('./projekteTour', () => ({ startProjekteTour: start }));

async function open(ready = true) {
  renderHook(() => useProjekteTour(ready));
  await act(() => vi.advanceTimersByTimeAsync(1500));
  await act(() => vi.dynamicImportSettled());
}

describe('useProjekteTour', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    account.value = undefined;
    account.isLoaded = true;
    // A phone: the other tours stay away there, this one does not.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('starts once and remembers it in the account', async () => {
    await open();
    expect(start).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith({ generator: 'popups', key: 'projekteTour', value: true });
  });

  it('stays quiet for someone who saw it on another device', async () => {
    account.value = true;
    await open();
    expect(start).not.toHaveBeenCalled();
  });

  it('waits for the account and for the page', async () => {
    account.isLoaded = false;
    await open();
    account.isLoaded = true;
    await open(false);
    expect(start).not.toHaveBeenCalled();
  });
});
