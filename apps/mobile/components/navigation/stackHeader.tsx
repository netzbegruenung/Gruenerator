import {
  type Href,
  type NativeStackNavigationOptions,
  type NativeStackOptionsArgs,
} from 'expo-router';
import { Platform } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { HEADING_FONT_BOLD } from '../../theme';
import { goBackOr } from '../../utils/navigation';

import { HeaderBackButton } from './HeaderBackButton';

type ScreenOptions = (
  args: NativeStackOptionsArgs<Record<string, object | undefined>>
) => NativeStackNavigationOptions;

/**
 * The native bar takes light or dark from the app, like every other view. By default the
 * router pins it to its own theme, which is always light here: after a switch to dark the
 * glass buttons kept their old colours on every tab. react-native-screens knows the
 * value, the router's type does not.
 */
export const FOLLOW_APP = 'unspecified' as 'light';

/** The title of every native bar, as `ScreenScaffold` sets it on the tabs. */
export const HEADER_TITLE_STYLE = {
  fontFamily: HEADING_FONT_BOLD,
  fontSize: Platform.OS === 'ios' ? 18 : 20,
};

/**
 * iOS 26: the page runs on beneath the clear bar. The title stands in it without glass, so
 * the edge is the hard one: the soft edge lets rows show through the letters.
 */
export const SCROLL_EDGE = { top: 'hard' } as const;

/**
 * `screenOptions` for every stack of pushed pages (`(focused)`, the
 * Grüneratoren): the native header, which on iOS 26 brings Liquid Glass, the
 * edge swipe and the grouped bar buttons —
 * see „Navigation nach iOS 26 und Android 17" in docs/CLAUDE-expo.md.
 *
 * On Android every page has our back button (an arrow in a circle; the native one cannot
 * have a ground). On iOS only the first screen of a nested stack does: the native
 * header knows only its own stack and draws none there, so a page opened
 * straight from a tab or a link had no way back. `goBackOr` leaves the stack
 * when there is a screen beneath it, and goes to `fallback` when there is not
 * (a cold link): the place the page is normally reached from, per route name.
 */
export function useStackScreenOptions(
  fallback: Href | ((routeName: string) => Href) = '/start'
): ScreenOptions {
  const theme = useTheme();
  return ({ navigation, route }) => ({
    headerShown: true,
    headerStyle: { backgroundColor: theme.background },
    headerTintColor: theme.text,
    headerTitleStyle: HEADER_TITLE_STYLE,
    headerUserInterfaceStyle: FOLLOW_APP,
    headerShadowVisible: false,
    // The chevron alone, as iOS 26 draws it; the title still names the button
    // for VoiceOver. Without one iOS took the route's spelling: "wissen" (#6271).
    headerBackTitle: 'Zurück',
    headerBackButtonDisplayMode: 'minimal',
    animation: 'slide_from_right',
    gestureEnabled: true,
    contentStyle: { backgroundColor: theme.background },
    ...((Platform.OS === 'android' ||
      (navigation.getState().routes[0]?.key as string | undefined) === route.key) && {
      headerLeft: () => (
        <HeaderBackButton
          onPress={() => goBackOr(typeof fallback === 'function' ? fallback(route.name) : fallback)}
        />
      ),
    }),
  });
}
