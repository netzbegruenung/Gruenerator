import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { type ReactNode } from 'react';

import FocusedLayout from '../app/(focused)/_layout';

type Options = Record<string, unknown>;
type ScreenOptionsFn = (args: {
  navigation: { getState: () => { routes: { key: string }[] } };
  route: { key: string; name: string };
}) => Options;

const layout: { screenOptions?: ScreenOptionsFn } = {};

jest.mock('expo-router', () => {
  const Stack = ({ children, screenOptions }: { children: ReactNode; screenOptions: unknown }) => {
    layout.screenOptions = screenOptions as ScreenOptionsFn;
    return children;
  };
  Stack.Screen = () => null;
  return { Stack, router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() } };
});

const optionsFor = (key: string, firstKey: string, name = 'vorlagen') =>
  layout.screenOptions!({
    navigation: { getState: () => ({ routes: [{ key: firstKey }] }) },
    route: { key, name },
  });

describe('FocusedLayout', () => {
  it('gives every pushed page the native header, its back button named "Zurück" (#6271)', async () => {
    await render(<FocusedLayout />);
    const options = optionsFor('b', 'a');
    expect(options.headerShown).toBe(true);
    expect(options.headerBackTitle).toBe('Zurück');
  });

  it('draws a back button on the first page of the stack, where the native one is missing', async () => {
    await render(<FocusedLayout />);
    expect(optionsFor('a', 'a').headerLeft).toBeInstanceOf(Function);
    expect(optionsFor('b', 'a').headerLeft).toBeUndefined();
  });
});
