import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { useSegments } from 'expo-router';
import { NativeTabs, type SrcIcon } from 'expo-router/native-tabs';
import { useState } from 'react';
import { useColorScheme } from 'react-native';

import meetingsIcon from '../../assets/tab-icons/meetings.png';
import projekteSelectedIcon from '../../assets/tab-icons/projekte-selected.png';
import projekteIcon from '../../assets/tab-icons/projekte.png';
import startIcon from '../../assets/tab-icons/start.png';
import studioSelectedIcon from '../../assets/tab-icons/studio-selected.png';
import studioIcon from '../../assets/tab-icons/studio.png';
import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { type SearchTab, TAB_SEARCH } from '../../stores/tabSearchStore';
import { darkTheme, lightTheme } from '../../theme';

import { useBarTabs } from './AppTabBar';
import { TabSearchBar } from './TabSearch';

/**
 * The tabs in their order on the bar, with web's glyph as a
 * template PNG (`scripts/build-tab-icons.ts`): UIKit's bar draws images, not
 * the SVG components `AppTabBar` uses, and SF Symbols looked unlike web and Android.
 */
const TABS: { name: string; icon: SrcIcon['src'] }[] = [
  { name: 'start', icon: startIcon },
  {
    name: 'studio',
    icon: {
      default: studioIcon,
      selected: studioSelectedIcon,
    },
  },
  {
    name: 'projekte',
    icon: {
      default: projekteIcon,
      selected: projekteSelectedIcon,
    },
  },
  { name: 'termine', icon: meetingsIcon },
];

/**
 * The tab bar on iOS: UIKit's own, so iOS 26 draws it as the floating Liquid
 * Glass capsule with labels, and a second tap on the active tab scrolls its
 * page to the top (UIKit's default). Android keeps `AppTabBar`.
 *
 * On a tab with a search (iOS 26) the field sits above the bar; on the way down the
 * bar shrinks and the field moves in beside it. On Start the four places stay.
 * Pages scroll under the glass; UIKit insets their scroll views, and
 * `useSafeAreaInsets` inside a tab includes the bar, so composers and buttons
 * stay clear of it. Every tab is declared, one without access is hidden.
 */
export function NativeTabBar() {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const barTabs = useBarTabs();
  const { allowed } = useAllowedFeatures();
  const segments: string[] = useSegments();
  // Kept while a page lies above the tabs, so the search is still there on the way back.
  const [tab, setTab] = useState<string>();
  if (segments[0] === '(tabs)' && segments[1] !== tab) setTab(segments[1]);
  const canSearch =
    isLiquidGlassAvailable() &&
    (tab !== 'termine' || allowed.has('meetings') || allowed.has('terminumfragen'));
  const searchTab = canSearch && tab && tab in TAB_SEARCH ? (tab as SearchTab) : null;

  return (
    <NativeTabs tintColor={theme.link} minimizeBehavior={searchTab ? 'onScrollDown' : 'never'}>
      {searchTab && (
        <NativeTabs.BottomAccessory>
          <TabSearchBar tab={searchTab} />
        </NativeTabs.BottomAccessory>
      )}
      {TABS.map((tab) => {
        const bar = barTabs.find((t) => t.name === tab.name);
        return (
          <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={!bar}>
            <NativeTabs.Trigger.Label>{bar?.label ?? tab.name}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon src={tab.icon} renderingMode="template" />
          </NativeTabs.Trigger>
        );
      })}
      <NativeTabs.Trigger name="index" hidden />
    </NativeTabs>
  );
}
