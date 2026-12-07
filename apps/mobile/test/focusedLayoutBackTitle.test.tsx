import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { type ReactNode } from 'react';

import FocusedLayout from '../app/(focused)/_layout';

const screens: { name: string; options?: Record<string, unknown> }[] = [];

jest.mock('expo-router', () => {
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Screen = (props: { name: string; options?: Record<string, unknown> }) => {
    screens.push(props);
    return null;
  };
  return { Stack };
});

describe('FocusedLayout', () => {
  it('names the back button "Zurück" on every tool header', async () => {
    await render(<FocusedLayout />);
    const tools = screens.filter((s) => s.options?.headerShown === true);
    expect(tools.length).toBeGreaterThan(5);
    for (const tool of tools) expect(tool.options?.headerBackTitle).toBe('Zurück');
  });
});
