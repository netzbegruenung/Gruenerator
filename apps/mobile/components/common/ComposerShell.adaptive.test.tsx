import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text, TextInput, View as MockView } from 'react-native';

import { lightTheme } from '../../theme';

import { ComposerShell } from './ComposerShell';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  Easing: { bezier: () => undefined },
  interpolate: (v: number, _from: number[], to: number[]) => (v ? to[1] : to[0]),
  useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
  useAnimatedStyle: (style: () => unknown) => style(),
  withDelay: (_ms: number, v: unknown) => v,
  withTiming: (v: unknown) => v,
}));
jest.mock('react-native-keyboard-controller', () => ({ useKeyboardHandler: () => {} }));
jest.mock('react-native-worklets', () => ({ scheduleOnUI: () => {} }));
jest.mock('../../hooks/useAccessibilityPreferences', () => ({
  useReduceMotion: () => false,
  useReduceTransparency: () => false,
}));

const mounted = jest.fn();
const unmounted = jest.fn();
afterEach(() => {
  jest.clearAllMocks();
});

/** Uncontrolled, like the composer's field: a remount would lose what was typed. */
function Field() {
  useEffect(() => {
    mounted();
    return () => {
      unmounted();
    };
  }, []);
  return <TextInput accessibilityLabel="Text input field" testID="field" />;
}

const shell = (expanded: boolean, withAction = false) => (
  <ComposerShell
    variant="adaptive"
    expanded={expanded}
    theme={lightTheme}
    input={<Field />}
    toolbarExtra={<Text>Modell</Text>}
    beforeAction={<Text>Mikrofon</Text>}
    action={withAction ? <Text>Senden</Text> : null}
  />
);

describe('ComposerShell adaptive', () => {
  it('keeps the same field while growing, shrinking and gaining a send button', async () => {
    const { rerender } = await render(shell(false));
    await fireEvent.changeText(screen.getByTestId('field'), 'H');
    await rerender(shell(true, true));
    await rerender(shell(false));

    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });

  it('hides the model button from screen readers at rest', async () => {
    const { rerender } = await render(shell(false));
    expect(screen.queryByText('Modell', { includeHiddenElements: false })).toBeNull();
    await rerender(shell(true));
    expect(screen.getByText('Modell', { includeHiddenElements: false })).toBeTruthy();
  });
});
