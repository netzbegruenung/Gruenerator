import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { NativeTabBar } from './NativeTabBar';

import type { ReactNode } from 'react';

let mockAllowed = new Set<string>();
const mockTabs: { name: string; hidden: boolean }[] = [];
jest.mock('../../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: mockAllowed, isLoading: false }),
}));
jest.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: () => false }));
jest.mock('expo-router', () => ({ useSegments: () => ['(tabs)', 'start'] }));
jest.mock('./TabSearch', () => ({ TabSearchBar: () => null }));
jest.mock('expo-router/native-tabs', () => {
  const Trigger = ({ name, hidden = false }: { name: string; hidden?: boolean }) => {
    mockTabs.push({ name, hidden });
    return null;
  };
  const NativeTabs = ({ children }: { children: ReactNode }) => children;
  return {
    NativeTabs: Object.assign(NativeTabs, {
      Trigger: Object.assign(Trigger, { Label: () => null, Icon: () => null }),
    }),
  };
});

const shown = async () => {
  await render(<NativeTabBar />);
  return mockTabs.filter((tab) => !tab.hidden).map((tab) => tab.name);
};

beforeEach(() => {
  mockTabs.length = 0;
});

describe('NativeTabBar', () => {
  it('shows the four places in their order and hides the index route', async () => {
    mockAllowed = new Set(['terminumfragen']);
    expect(await shown()).toEqual(['start', 'studio', 'projekte', 'termine']);
  });

  it('leaves out Termine without access to any of its parts', async () => {
    mockAllowed = new Set(['sites']);
    expect(await shown()).toEqual(['start', 'studio', 'projekte']);
  });
});
