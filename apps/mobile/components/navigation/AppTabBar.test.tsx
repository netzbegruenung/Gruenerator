import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { AppTabBar } from './AppTabBar';

import type { BottomTabBarProps } from 'expo-router/tabs';

let mockAllowed = new Set<string>();
jest.mock('../../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: mockAllowed, isLoading: false }),
}));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn() }));
// Its module pulls in the whole chat package; the bar only needs it drawn.
jest.mock('../chat/GrueneratorLoadingIcon', () => ({ GrueneratorLoadingIcon: () => null }));

const ROUTES = ['start', 'projekte', 'studio', 'termine', 'index'].map((name) => ({
  key: `${name}-key`,
  name,
}));

function renderBar(activeIndex: number, defaultPrevented = false) {
  const emit = jest.fn((_event: unknown) => ({ defaultPrevented }));
  const navigateToTab = jest.fn((_key: string) => undefined);
  const props = {
    state: { index: activeIndex, routes: ROUTES },
    descriptors: {},
    emitter: { emit },
    navigateToTab,
    insets: { top: 0, right: 0, bottom: 34, left: 0 },
  } as unknown as BottomTabBarProps;
  return { view: render(<AppTabBar {...props} />), emit, navigateToTab };
}

const labels = () => screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel as unknown);

beforeEach(() => {
  mockAllowed = new Set(['terminumfragen']);
});

describe('AppTabBar', () => {
  it('names each of the four tabs for screen readers and leaves the index route out', async () => {
    await renderBar(0).view;
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel as unknown)).toEqual([
      'Start',
      'Projekte',
      'Workplace',
      'Termine',
    ]);
  });

  it('marks the active tab as selected', async () => {
    await renderBar(2).view;
    expect(screen.getByRole('tab', { name: 'Workplace' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Start' })).not.toBeSelected();
  });

  it('switches tabs without haptic feedback', async () => {
    const { view, emit, navigateToTab } = renderBar(0);
    await view;
    await fireEvent.press(screen.getByRole('tab', { name: 'Termine' }));
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'tabPress', target: 'termine-key' })
    );
    expect(navigateToTab).toHaveBeenCalledWith('termine-key');
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('stays put on the open tab', async () => {
    const { view, navigateToTab } = renderBar(1);
    await view;
    await fireEvent.press(screen.getByRole('tab', { name: 'Projekte' }));
    expect(navigateToTab).not.toHaveBeenCalled();
  });

  it('leaves out Termine without access to any of its parts', async () => {
    mockAllowed = new Set(['sites']);
    await renderBar(0).view;
    expect(labels()).toEqual(['Start', 'Projekte', 'Workplace']);
  });

  it('stays put when a tabPress listener prevents the switch', async () => {
    const { view, navigateToTab } = renderBar(0, true);
    await view;
    await fireEvent.press(screen.getByRole('tab', { name: 'Termine' }));
    expect(navigateToTab).not.toHaveBeenCalled();
  });
});
