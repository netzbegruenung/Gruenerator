import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { AppDrawer } from './AppDrawer';

import type { ReactNode } from 'react';

const drawerProps: Array<Record<string, unknown>> = [];

jest.mock('react-native-drawer-layout', () => ({
  Drawer: (props: Record<string, unknown> & { children: ReactNode }) => {
    drawerProps.push(props);
    return props.children;
  },
}));
jest.mock('@assistant-ui/react-native', () => ({
  AssistantRuntimeProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('../../hooks/useChatDrawerRuntime', () => ({
  useChatDrawerRuntime: () => ({
    threads: { getState: () => ({ isLoading: false }), reload: jest.fn() },
  }),
}));
jest.mock('../chat/ThreadListDrawer', () => ({ ThreadListDrawer: () => null }));

// jest's React Native environment has no idle callbacks.
Object.assign(globalThis, { requestIdleCallback: () => 0, cancelIdleCallback: () => undefined });

describe('AppDrawer', () => {
  it('names the overlay in German, not with the library default "Close drawer" (#6271)', async () => {
    await render(<AppDrawer>{null}</AppDrawer>);
    expect(drawerProps.at(-1)?.overlayAccessibilityLabel).toBe('Chatliste schließen');
  });
});
