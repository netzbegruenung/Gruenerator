import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { type ReactNode } from 'react';

import { useTabBarStore } from '../../stores/tabBarStore';
import { useToolFavoritesStore } from '../../stores/toolFavoritesStore';

import { ToolsScreen } from './ToolsScreen';

type SheetCallback = (index?: number) => void;
type SheetOptions = { title?: string; options: string[] };
const sheets: { options: SheetOptions; pick: SheetCallback }[] = [];

jest.mock('@expo/react-native-action-sheet', () => ({
  useActionSheet: () => ({
    showActionSheetWithOptions: (options: SheetOptions, pick: SheetCallback) => {
      sheets.push({ options, pick });
    },
  }),
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../wissen/WissenHeadlines', () => ({ WissenHeadlines: () => null }));
jest.mock('../../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: new Set(), isLoading: false }),
}));
jest.mock('../../hooks/monitor/monitorLocale', () => ({ useMonitorLocale: () => 'de-DE' }));
jest.mock('../navigation/ScreenScaffold', () => ({
  ScreenScaffold: ({ children }: { children: ReactNode }) => children,
}));

/** The last sheet opened: its options, and a way to pick one by its label. */
function lastSheet() {
  const sheet = sheets[sheets.length - 1];
  return {
    title: sheet.options.title,
    options: sheet.options.options,
    choose: (label: string) => sheet.pick(sheet.options.options.indexOf(label)),
  };
}

async function longPress(title: string) {
  await fireEvent(screen.getByRole('button', { name: new RegExp(`^${title}`) }), 'longPress');
}

beforeEach(() => {
  sheets.length = 0;
  jest.clearAllMocks();
  useTabBarStore.setState({ slots: ['projekte', 'studio'] });
  useToolFavoritesStore.setState({ favorites: [] });
});

describe('ToolsScreen', () => {
  it('lists Projekte and the Workplace first, then the tools', async () => {
    await render(<ToolsScreen />);
    const names = screen
      .getAllByRole(/button|link/)
      .map((t) => t.props.accessibilityLabel as string);
    expect(names.slice(0, 2)).toEqual([
      'Projekte, in der Tableiste',
      'Workplace, in der Tableiste',
    ]);
    expect(names).toEqual(expect.arrayContaining(['Marktplatz', 'Übersetzer']));
  });

  it("offers a full bar's tabs to replace, in one menu", async () => {
    await render(<ToolsScreen />);
    await longPress('Marktplatz');
    expect(lastSheet().options).toEqual([
      'Statt Projekte anheften',
      'Statt Workplace anheften',
      'In der Seitenleiste anheften',
      'Abbrechen',
    ]);
    lastSheet().choose('Statt Projekte anheften');
    expect(useTabBarStore.getState().slots).toEqual(['marktplatz', 'studio']);
    expect(sheets).toHaveLength(1);
  });

  it('changes nothing when the person cancels', async () => {
    await render(<ToolsScreen />);
    await longPress('Marktplatz');
    lastSheet().choose('Abbrechen');
    expect(useTabBarStore.getState().slots).toEqual(['projekte', 'studio']);
  });

  it('pins straight into a free place', async () => {
    useTabBarStore.setState({ slots: ['studio'] });
    await render(<ToolsScreen />);
    await longPress('Übersetzer');
    lastSheet().choose('An die Tableiste anheften');
    expect(useTabBarStore.getState().slots).toEqual(['studio', 'uebersetzer']);
    expect(sheets).toHaveLength(1);
  });

  it('unpins Projekte, which offers no drawer pin', async () => {
    await render(<ToolsScreen />);
    await longPress('Projekte');
    expect(lastSheet().options).toEqual(['Von der Tableiste lösen', 'Abbrechen']);
    lastSheet().choose('Von der Tableiste lösen');
    expect(useTabBarStore.getState().slots).toEqual(['studio']);
  });

  it('still pins into the drawer', async () => {
    await render(<ToolsScreen />);
    await longPress('Übersetzer');
    lastSheet().choose('In der Seitenleiste anheften');
    expect(useToolFavoritesStore.getState().favorites).toEqual(['uebersetzer']);
  });

  it('opens a pinned tool as its tab and an unpinned one above the bar', async () => {
    useTabBarStore.setState({ slots: ['marktplatz', 'studio'] });
    await render(<ToolsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Marktplatz/ }));
    expect(router.navigate).toHaveBeenCalledWith('/tab-marktplatz');
    await fireEvent.press(screen.getByRole('button', { name: /^Übersetzer/ }));
    expect(router.push).toHaveBeenCalledWith('/(focused)/uebersetzer');
  });

  it('opens Projekte as its tab even when a tool took its place', async () => {
    useTabBarStore.setState({ slots: ['marktplatz', 'studio'] });
    await render(<ToolsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Projekte/ }));
    expect(router.navigate).toHaveBeenCalledWith('/projekte');
  });
});
