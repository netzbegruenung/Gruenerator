import { type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { type ComponentProps, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';
import { type SFSymbol } from 'sf-symbols-typescript';

import { EndsAboveTabBar } from '../../hooks/useTabBarClearance';
import { useTheme } from '../../hooks/useTheme';
import {
  type SearchTab,
  setTabQuery,
  TAB_SEARCH,
  useTabSearchStore,
} from '../../stores/tabSearchStore';
import { MenuActionSheet } from '../chat/MenuActionSheet';
import { Fab } from '../common/Fab';
import { FabMenu } from '../common/FabMenu';

import { ScreenScaffold } from './ScreenScaffold';
import { SidebarMenuButton } from './SidebarMenuButton';
import { TabSearchField } from './TabSearch';

export interface TabAction {
  label: string;
  icon: SFSymbol;
  /** The same for Android's menu (`FabMenu`). */
  glyph?: IoniconsIconName;
  run: () => void;
}

type Props = Pick<
  ComponentProps<typeof ScreenScaffold>,
  'title' | 'pageColor' | 'backdrop' | 'headerRight' | 'children'
> & {
  /** The page filters on `useTabQuery`. */
  search?: SearchTab | null;
  /** What the plus makes: top right on iOS, the floating button on Android. */
  actions?: TabAction[];
};

/** Material's limit for a FAB menu; a longer list opens as a sheet. */
const FAB_MENU_MAX = 6;

/**
 * The page of a tab, inside its `TabStack`. iOS: the native bar with the menu button and
 * the plus (or `headerRight`), the search above the tab bar (`TabSearch`), before iOS 26 in
 * the bar; Android: `ScreenScaffold` and a floating plus; the page's ground runs on under the
 * tab bar, the content stops above it.
 *
 * iOS lays its bar over the page, so the scroll view comes first among the children (the
 * tab bar looks for it there) and takes `contentInsetAdjustmentBehavior="automatic"`. Pin
 * nothing below the bar: Apple's edge effect ends at it. With a `backdrop` the page does not
 * scroll: the picture runs up behind the bar, the content starts below it.
 */
export function TabScreen({
  title,
  pageColor,
  backdrop,
  search,
  headerRight,
  actions = [],
  children,
}: Props) {
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
  const query = useTabSearchStore((s) => (search ? (s.queries[search] ?? '') : ''));
  const [isAdding, setAdding] = useState(false);
  if (Platform.OS !== 'ios') {
    const only = actions.length === 1 ? actions[0] : null;
    const isMenu = actions.length > 1 && actions.length <= FAB_MENU_MAX;
    return (
      <ScreenScaffold
        title={title}
        {...{ pageColor, backdrop, headerRight }}
        {...(search && {
          search: {
            value: query,
            placeholder: TAB_SEARCH[search],
            onChange: (text) => setTabQuery(search, text),
          },
        })}
      >
        <EndsAboveTabBar value>
          <SafeAreaView edges={{ bottom: true }} style={{ flex: 1 }}>
            {children}
            {only ? (
              <Fab icon="add" onPress={only.run} accessibilityLabel={only.label} />
            ) : isMenu ? (
              <FabMenu
                items={actions.map(({ label, glyph, run }) => ({
                  label,
                  icon: glyph ?? 'add',
                  run,
                }))}
              />
            ) : (
              actions.length > 0 && (
                <Fab icon="add" onPress={() => setAdding(true)} accessibilityLabel="Neu" />
              )
            )}
          </SafeAreaView>
        </EndsAboveTabBar>
        {actions.length > FAB_MENU_MAX && (
          <MenuActionSheet
            visible={isAdding}
            theme={theme}
            heading="Neu"
            actions={actions.map(({ label }) => ({ id: label, title: label }))}
            onSelect={(id) => actions.find(({ label }) => label === id)?.run()}
            onClose={() => setAdding(false)}
          />
        )}
      </ScreenScaffold>
    );
  }
  const isGlass = isLiquidGlassAvailable();
  return (
    <>
      {backdrop}
      {backdrop ? <View style={{ flex: 1, paddingTop: headerHeight }}>{children}</View> : children}
      <Stack.Screen
        options={{
          headerSearchBarOptions:
            search && !isGlass
              ? {
                  placeholder: TAB_SEARCH[search],
                  placement: 'integratedButton',
                  allowToolbarIntegration: false,
                  hideWhenScrolling: false,
                  onChangeText: (e) => setTabQuery(search, e.nativeEvent.text),
                  onCancelButtonPress: () => setTabQuery(search, ''),
                }
              : undefined,
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View>
          <SidebarMenuButton color={theme.text} size={24} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      {headerRight ? (
        <Stack.Toolbar placement="right">
          {/* A picture, not a symbol: it stands without a glass capsule around it. */}
          <Stack.Toolbar.View hidesSharedBackground>{headerRight}</Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="plus" accessibilityLabel="Neu" hidden={actions.length === 0}>
            {actions.map(({ label, icon, run }) => (
              <Stack.Toolbar.MenuAction key={label} icon={icon} onPress={run}>
                {label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      )}
      {search && isGlass && <TabSearchField tab={search} />}
    </>
  );
}
