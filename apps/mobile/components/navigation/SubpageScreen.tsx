import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import {
  cloneElement,
  createContext,
  use,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Platform,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { TestPhaseBadge } from '../common/TestPhaseBadge';

import { HEADER_TITLE_STYLE, SCROLL_EDGE } from './stackHeader';

/**
 * A pushed page: its title and actions go into the native stack header (set
 * up by `useStackScreenOptions` in the layout), the page fills the rest.
 * The counterpart of `ScreenScaffold`, which stays for the tab roots — they
 * carry the drawer button and the native tab bar's scroll chain.
 *
 * What the page shows goes into `UnderHeader`: with Liquid Glass the page runs on beneath
 * the clear bar, on Android the bar takes a shade as soon as something is beneath it.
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
 */
export function SubpageScreen({
  title,
  isTestPhase = false,
  headerRight,
  pageColor,
  search,
  children,
}: {
  title: string;
  /** „Testphase“ beside the title. */
  isTestPhase?: boolean;
  headerRight?: ReactElement | null;
  /** `#rrggbb` */
  pageColor?: string;
  search?: { placeholder: string; onChange: (query: string) => void };
  children: ReactNode;
}) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const background = pageColor ?? theme.background;
  const [isCovering, setCovering] = useState(false);
  return (
    <CoverContext value={setCovering}>
      <Stack.Screen
        options={{
          title,
          headerTitle: isTestPhase ? () => <TestPhaseTitle title={title} /> : undefined,
          ...(isLiquidGlassAvailable()
            ? {
                headerTransparent: true,
                headerStyle: { backgroundColor: 'transparent' },
                scrollEdgeEffects: SCROLL_EDGE,
              }
            : {
                headerStyle: {
                  backgroundColor: isCovering ? shade(background, isDark) : background,
                },
              }),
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
    </CoverContext>
  );
}

function TestPhaseTitle({ title }: { title: string }) {
  const theme = useTheme();
  return (
    <View style={styles.title} accessible accessibilityRole="header">
      <Text style={[HEADER_TITLE_STYLE, { color: theme.text }]}>{title}</Text>
      <TestPhaseBadge />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

const CoverContext = createContext<(isCovering: boolean) => void>(() => {});

/** Material's raised bar: the page's own colour, a step darker (in dark mode lighter). */
function shade(hex: string, isDark: boolean): string {
  const [target, amount] = isDark ? [255, 0.08] : [0, 0.05];
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgb(${channels.map((c) => Math.round(c + (target - c) * amount)).join(', ')})`;
}

type Scrolling = Pick<
  ScrollViewProps,
  'onScroll' | 'scrollEventThrottle' | 'contentInsetAdjustmentBehavior'
>;

/**
 * Around the scroll view or list of a `SubpageScreen`. iOS insets it below the bar that lies
 * over the page; Android tells the bar when something has moved beneath it.
 */
export function UnderHeader({ children }: { children: ReactElement<Scrolling> }) {
  const setCovering = use(CoverContext);
  const { onScroll, scrollEventThrottle = 32 } = children.props;
  return cloneElement(
    children,
    Platform.OS === 'ios'
      ? { contentInsetAdjustmentBehavior: 'automatic' }
      : {
          scrollEventThrottle,
          onScroll: (e) => {
            setCovering(e.nativeEvent.contentOffset.y > 0);
            onScroll?.(e);
          },
        }
  );
}

/** For what does not scroll by itself (loading, an error): otherwise it stood under iOS's bar. */
export function StaticUnderHeader({ children }: { children: ReactNode }) {
  return (
    <UnderHeader>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>{children}</ScrollView>
    </UnderHeader>
  );
}

/** How much of a `SubpageScreen`'s scroll view the bar covers: what `contentOffset.y` starts at. */
export function useHeaderOverlap(): number {
  const height = useHeaderHeight();
  return isLiquidGlassAvailable() ? height : 0;
}
