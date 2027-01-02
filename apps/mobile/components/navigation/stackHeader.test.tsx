import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useStackScreenOptions } from './stackHeader';

type Args = Parameters<ReturnType<typeof useStackScreenOptions>>[0];

/** The options of a page in a stack of two. */
async function optionsOf(key: string) {
  const { result } = await renderHook(() => useStackScreenOptions());
  return result.current({
    route: { key, name: key },
    navigation: { getState: () => ({ routes: [{ key: 'first' }, { key: 'second' }] }) },
  } as unknown as Args);
}

describe('useStackScreenOptions', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('leaves iOS its own back button, except on the first page', async () => {
    expect((await optionsOf('first')).headerLeft).toBeDefined();
    expect((await optionsOf('second')).headerLeft).toBeUndefined();
  });

  it('draws the back button on every page on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    expect((await optionsOf('first')).headerLeft).toBeDefined();
    expect((await optionsOf('second')).headerLeft).toBeDefined();
  });
});
