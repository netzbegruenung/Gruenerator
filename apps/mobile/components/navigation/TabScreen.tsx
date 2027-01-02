import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { type ComponentProps } from 'react';
import { Platform, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';

import { ScreenScaffold } from './ScreenScaffold';
import { SidebarMenuButton } from './SidebarMenuButton';

type Props = Pick<
  ComponentProps<typeof ScreenScaffold>,
  'title' | 'pageColor' | 'backdrop' | 'search' | 'headerRight' | 'children'
>;

/**
 * The page of a tab, inside its `TabStack`. iOS: the native bar with the menu button, the
 * platform's own search and `headerRight`; Android: `ScreenScaffold`.
 *
 * iOS lays its bar over the page, so the scroll view comes first among the children (the
 * tab bar looks for it there) and takes `contentInsetAdjustmentBehavior="automatic"`. Pin
 * nothing below the bar: Apple's edge effect ends at it. With a `backdrop` the page does not
 * scroll: the picture runs up behind the bar, the content starts below it.
 */
export function TabScreen({ title, pageColor, backdrop, search, headerRight, children }: Props) {
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
  if (Platform.OS !== 'ios') {
    return (
      <ScreenScaffold title={title} {...{ pageColor, backdrop, search, headerRight }}>
        {children}
      </ScreenScaffold>
    );
  }
  return (
    <>
      {backdrop}
      {backdrop ? <View style={{ flex: 1, paddingTop: headerHeight }}>{children}</View> : children}
      <Stack.Screen
        options={{
          headerSearchBarOptions: search && {
            placeholder: search.placeholder,
            placement: 'integratedButton',
            allowToolbarIntegration: false,
            hideWhenScrolling: false,
            onChangeText: (e) => search.onChange(e.nativeEvent.text),
            onCancelButtonPress: () => search.onChange(''),
          },
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View>
          <SidebarMenuButton color={theme.text} size={24} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      {headerRight && (
        <Stack.Toolbar placement="right">
          {/* A picture, not a symbol: it stands without a glass capsule around it. */}
          <Stack.Toolbar.View hidesSharedBackground>{headerRight}</Stack.Toolbar.View>
        </Stack.Toolbar>
      )}
    </>
  );
}
