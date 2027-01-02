import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { Text as MockText } from 'react-native';

import { TabStack } from './TabStack';

let mockFocused = false;
jest.mock('expo-router', () => ({
  Stack: () => <MockText>Seite</MockText>,
  useIsFocused: () => mockFocused,
}));
jest.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: () => false }));
jest.mock('../../hooks/useTheme', () => ({ useTheme: () => ({ text: '#000' }) }));
jest.mock('./stackHeader', () => ({}));

const tab = () => <TabStack title="Projekte" pageColor="#fff" />;

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('TabStack', () => {
  it('renders the open tab at once', async () => {
    mockFocused = true;
    await render(tab());
    expect(screen.getByText('Seite')).toBeTruthy();
  });

  it('holds a hidden tab back until Start stands', async () => {
    mockFocused = false;
    await render(tab());
    expect(screen.queryByText('Seite')).toBeNull();
    await act(async () => jest.advanceTimersByTime(2000));
    expect(screen.getByText('Seite')).toBeTruthy();
  });

  it('renders a hidden tab as soon as it is opened, and keeps it', async () => {
    mockFocused = false;
    await render(tab());
    mockFocused = true;
    await screen.rerender(tab());
    expect(screen.getByText('Seite')).toBeTruthy();
    mockFocused = false;
    await screen.rerender(tab());
    expect(screen.getByText('Seite')).toBeTruthy();
  });
});
