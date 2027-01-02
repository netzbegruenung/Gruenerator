import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { FabMenu } from './FabMenu';

import type * as ReactModule from 'react';
import type * as ReactNative from 'react-native';

// The test renderer measures nothing, so the button reports a place of its own.
jest.mock('./Fab', () => {
  const React = jest.requireActual<typeof ReactModule>('react');
  const { Pressable } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    Fab: ({ ref, accessibilityLabel, onPress }: Record<string, unknown>) => {
      React.useImperativeHandle(ref as ReactModule.Ref<object>, () => ({
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(300, 700, 56, 56),
      }));
      return React.createElement(Pressable, {
        accessibilityRole: 'button',
        accessibilityLabel: accessibilityLabel as string,
        onPress: onPress as () => void,
      });
    },
  };
});

describe('FabMenu', () => {
  it('opens above the button, runs the chosen action and closes', async () => {
    const run = jest.fn();
    await render(
      <FabMenu
        items={[
          { label: 'Neues Projekt', icon: 'folder-outline', run },
          { label: 'Neues Rezept', icon: 'document-text-outline', run: jest.fn() },
        ]}
      />
    );
    expect(screen.queryByText('Neues Projekt')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Neu' }));
    expect(screen.getByText('Neues Rezept')).toBeTruthy();
    await fireEvent.press(screen.getByText('Neues Projekt'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Neues Projekt')).toBeNull();
  });
});
