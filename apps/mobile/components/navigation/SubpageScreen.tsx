import { Stack } from 'expo-router';
import { type ReactElement, type ReactNode } from 'react';

import { useTheme } from '../../hooks/useTheme';

/**
 * A pushed page: its title and actions go into the native stack header (set
 * up by `useStackScreenOptions` in the layout), the page fills the rest.
 * The counterpart of `ScreenScaffold`, which stays for the tab roots — they
 * carry the drawer button and the native tab bar's scroll chain.
 *
 * `pageColor` paints header and page alike, so the bar does not sit on the
 * page as a band of another colour. It goes on the screen (`contentStyle`),
 * not on a wrapping View: iOS finds a page's scroll view only through each
 * view's FIRST subview (`RNSScrollViewFinder`; the native search and the
 * inset below a translucent bar hang on it), and Fabric gives a View with
 * only a background its own empty native view while mounting its children
 * into the parent — that empty view would come first. `headerRight` holds the page's own
 * actions; a pushed page shows no profile menu.
 *
 * `search` is the platform's own search in the header: on iOS a magnifier at
 * the trailing edge that opens into the field (`integratedButton`, kept out
 * of the bottom toolbar so it sits where the tab pages put theirs), on
 * Android the toolbar's search action. The page filters on what it reports.
 * With a search bar iOS lays the header over the page, so the page's scroll
 * view needs `contentInsetAdjustmentBehavior="automatic"` — without it the
 * first rows sat under the bar (measured: frame y 0, bar 62–116).
 */
export function SubpageScreen({
  title,
  headerRight,
  pageColor,
  search,
  children,
}: {
  title: string;
  headerRight?: ReactElement | null;
  pageColor?: string;
  search?: { placeholder: string; onChange: (query: string) => void };
  children: ReactNode;
}) {
  const theme = useTheme();
  const background = pageColor ?? theme.background;
  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerStyle: { backgroundColor: background },
          contentStyle: { backgroundColor: background },
          headerRight: headerRight ? () => headerRight : undefined,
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
      {children}
    </>
  );
}
