import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { useTabBarStore } from '../../stores/tabBarStore';

import { AppTabBar } from './AppTabBar';

import type { BottomTabBarProps } from 'expo-router/tabs';

let mockAllowed = new Set<string>();
jest.mock('../../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: mockAllowed, isLoading: false }),
}));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn() }));
// Its module pulls in the whole chat package; the bar only needs it drawn.
jest.mock('../chat/GrueneratorLoadingIcon', () => ({ GrueneratorLoadingIcon: () => null }));

const ROUTES = [
  'start',
  'projekte',
  'studio',
  'tools',
  'tab-marktplatz',
  'tab-uebersetzer',
  'tab-parteitage',
  'tab-sites',
  'index',
].map((name) => ({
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
  useTabBarStore.setState({ slots: ['projekte', 'studio'] });
  mockAllowed = new Set();
});

describe('AppTabBar', () => {
  it('names each of the four tabs for screen readers and leaves the index route out', async () => {
    await renderBar(0).view;
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel as unknown)).toEqual([
      'Start',
      'Projekte',
      'Workplace',
      'Tools',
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
    await fireEvent.press(screen.getByRole('tab', { name: 'Tools' }));
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'tabPress', target: 'tools-key' })
    );
    expect(navigateToTab).toHaveBeenCalledWith('tools-key');
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('stays put on the open tab', async () => {
    const { view, navigateToTab } = renderBar(1);
    await view;
    await fireEvent.press(screen.getByRole('tab', { name: 'Projekte' }));
    expect(navigateToTab).not.toHaveBeenCalled();
  });

  it('draws a pinned tool in the place it took, and switches to its tab', async () => {
    useTabBarStore.setState({ slots: ['marktplatz', 'studio'] });
    const { view, navigateToTab } = renderBar(0);
    await view;
    expect(labels()).toEqual(['Start', 'Marktplatz', 'Workplace', 'Tools']);
    await fireEvent.press(screen.getByRole('tab', { name: 'Marktplatz' }));
    expect(navigateToTab).toHaveBeenCalledWith('tab-marktplatz-key');
  });

  it('marks a pinned tool selected while its tab is open', async () => {
    useTabBarStore.setState({ slots: ['projekte', 'uebersetzer'] });
    await renderBar(ROUTES.findIndex((r) => r.name === 'tab-uebersetzer')).view;
    expect(screen.getByRole('tab', { name: 'Übersetzer' })).toBeSelected();
  });

  it('keeps Start and Tools when both places are emptied', async () => {
    useTabBarStore.setState({ slots: [] });
    await renderBar(0).view;
    expect(labels()).toEqual(['Start', 'Tools']);
  });

  it('leaves out a tool the person may not use', async () => {
    useTabBarStore.setState({ slots: ['parteitage', 'studio'] });
    await renderBar(0).view;
    expect(labels()).toEqual(['Start', 'Workplace', 'Tools']);
  });

  it('shows it once they may', async () => {
    useTabBarStore.setState({ slots: ['parteitage', 'sites'] });
    mockAllowed = new Set(['parteitage', 'sites']);
    await renderBar(0).view;
    expect(labels()).toEqual(['Start', 'Parteitage', 'Websites', 'Tools']);
  });

  it('stays put when a tabPress listener prevents the switch', async () => {
    const { view, navigateToTab } = renderBar(0, true);
    await view;
    await fireEvent.press(screen.getByRole('tab', { name: 'Tools' }));
    expect(navigateToTab).not.toHaveBeenCalled();
  });
});
