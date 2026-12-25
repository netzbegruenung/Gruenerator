import { Ionicons } from '@react-native-vector-icons/ionicons';
import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { type ReactElement, type ReactNode, useContext, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useContentColumn } from '../../hooks/useLayout';
import { colors, spacing, lightTheme, darkTheme, HEADING_FONT_BOLD, BODY_FONT } from '../../theme';
import { SearchField } from '../agentura/SearchField';

import { BACK_ICON, HEADER_BACK_ICON_SIZE } from './HeaderBackButton';
import { ProfileMenu } from './ProfileMenu';
import { SidebarMenuButton } from './SidebarMenuButton';

/**
 * Shared tab-screen chrome: top-safe area + the app gradient background + the standard
 * header bar (drawer button · centered title · profile menu). Screens render only their
 * own content as children.
 *
 * Pass `backdrop` to layer a per-tab background behind the content (the mobile echoes of
 * the web workplace's per-tab tints: Chat sunrise, Wissen pink, Arbeiten flat). It renders
 * above the default app gradient but below the header + content.
 *
 * `headerRight` is the trailing slot, and it holds exactly ONE control. It
 * defaults to the profile menu; a screen that has something more useful to put
 * there replaces it (Arbeiten and Studio: the grid/list switch). It used to be
 * two props — a free `action` slot AND a `showProfile` flag — which let a screen
 * put two controls side by side and squeeze the title between them. One slot
 * makes that impossible rather than merely discouraged. `ReactElement` rather
 * than `ReactNode` for the same reason: an array does not typecheck.
 *
 * Pass `headerRight={null}` to give the title the whole bar. The chat does: agent
 * names run to 45 characters ("Bürger*innenanfragen (Mecklenburg-Vorpommern)"),
 * and naming the agent matters more there than a control that is one tap away
 * through the drawer anyway.
 *
 * `onBack` swaps the drawer button for a back arrow. That is what the pushed
 * screens (Agentura, Projekte) use: same chrome as the tabs, but the leading
 * control has to lead somewhere — a hamburger on a screen you arrived at by
 * pushing offers the wrong way out.
 *
 * `search` makes the page searchable the way iOS 26 and Material 3 both do it
 * on a page with a tab bar: a magnifier takes the trailing slot (in place of
 * `headerRight`), and tapped, the bar itself turns into the field — focused,
 * with „Abbrechen", which clears the search and gives the bar back. The page
 * filters on `value`; the field never sits in the content.
 *
 * `titleNode` replaces the title text in the middle of the bar — the workplace
 * shell puts its Chat | Arbeiten pills there.
 *
 * `pageColor` paints the page in one flat colour instead of the app gradient.
 * A tab screen that scrolls uses it rather than a `backdrop`: on iOS the native
 * tab bar finds a tab's scroll view only by following each view's FIRST subview
 * (react-native-screens `RNSScrollViewFinder`), and shrinking on scroll,
 * scroll-to-top on a second tap and the inset above the bar all hang on that.
 * So on iOS the content comes first in the tree and the header after it, laid
 * out on top by `column-reverse` (VoiceOver reads by position, so the header
 * still comes first), and nothing may be drawn as a view in front of it — the
 * gradient and `pageColor` are the container's own background. A `backdrop`
 * view still has to come first to sit behind, so a screen with one gives that up.
 */
export function ScreenScaffold({
  title,
  titleNode,
  children,
  backdrop,
  onBack,
  headerRight,
  pageColor,
  search,
}: {
  title: string;
  titleNode?: ReactElement;
  children: ReactNode;
  backdrop?: ReactNode;
  onBack?: () => void;
  headerRight?: ReactElement | null;
  pageColor?: string;
  search?: { value: string; placeholder: string; onChange: (query: string) => void };
}) {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const [searching, setSearching] = useState(false);
  const right = search ? (
    <Pressable
      onPress={() => setSearching(true)}
      hitSlop={8}
      accessibilityLabel={search.placeholder.replace(/ …$/, '')}
      accessibilityRole="button"
      style={styles.backButton}
    >
      <Ionicons name="search" size={24} color={theme.text} />
    </Pressable>
  ) : headerRight === undefined ? (
    <ProfileMenu />
  ) : (
    headerRight
  );
  // Same cap as the content below, so the drawer button and the profile menu stop
  // where the page stops. Pinned to the screen edges they sat ~990dp apart on an
  // iPad with the title marooned between them, reading as three unrelated
  // controls rather than as one bar.
  const headerColumn = useContentColumn('grid');
  // Breite der rechten Bedienelemente, gemessen. Beide Seiten bekommen sie als
  // Mindestbreite: der Titel bleibt mittig und kürzt sich, statt unter die
  // Knöpfe zu laufen (Projektseite 22.11.2026: „Live-Test OV Mus…“ unter
  // „+“ und Personen-Knopf). `minWidth: 40` allein deckte nur EINEN Knopf.
  const [sideWidth, setSideWidth] = useState(0);
  const sideStyle = sideWidth > 0 ? { minWidth: Math.max(40, sideWidth) } : null;
  // On a tab the bar floats over the screen (AppTabBar): the backdrop runs
  // under it, the content stops above it. A margin, not padding: a child
  // placed absolutely (a FAB) measures from the padding edge and would land
  // on the bar. Outside the tabs there is no bar.
  const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;

  const dark = colorScheme === 'dark';
  const pageBackground = pageColor
    ? { backgroundColor: pageColor }
    : dark
      ? { backgroundColor: colors.grey[950] }
      : { backgroundImage: `linear-gradient(${colors.white}, rgba(95, 133, 117, 0.05))` };

  const header =
    search && searching ? (
      <View style={[headerColumn, styles.header, styles.searchHeader]}>
        <View style={styles.searchField}>
          <SearchField
            value={search.value}
            onChange={search.onChange}
            placeholder={search.placeholder}
            autoFocus
          />
        </View>
        <Pressable
          onPress={() => {
            search.onChange('');
            setSearching(false);
          }}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={[styles.cancel, { color: colors.primary[600] }]}>Abbrechen</Text>
        </Pressable>
      </View>
    ) : (
      <View style={[headerColumn, styles.header]}>
        <View style={[styles.headerSide, sideStyle]}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={8}
              accessibilityLabel="Zurück"
              accessibilityRole="button"
              style={styles.backButton}
            >
              <Ionicons name={BACK_ICON} size={HEADER_BACK_ICON_SIZE} color={theme.text} />
            </Pressable>
          ) : (
            <SidebarMenuButton color={theme.text} size={24} />
          )}
        </View>
        {/* Agent names run longer than the tab titles this header was built
            for — without this a long one wraps and grows the whole bar. */}
        {titleNode ?? (
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
        )}
        <View style={[styles.headerSide, styles.headerSideRight, sideStyle]}>
          {right ? (
            <View
              style={styles.headerRightContent}
              onLayout={(e) => setSideWidth(Math.ceil(e.nativeEvent.layout.width))}
            >
              {right}
            </View>
          ) : null}
        </View>
      </View>
    );
  const content = (
    <View style={[styles.container, { marginBottom: tabBarHeight }]}>{children}</View>
  );

  // The background sits on the SafeAreaView itself, not on a wrapping View:
  // Fabric gives a View with only a background its own native view but still
  // mounts its children into the parent, so that empty view would come first.
  return (
    <SafeAreaView
      style={[styles.container, pageBackground, CONTENT_FIRST && styles.contentFirst]}
      edges={['top', 'left', 'right']}
    >
      {backdrop}
      {CONTENT_FIRST ? content : header}
      {CONTENT_FIRST ? header : content}
    </SafeAreaView>
  );
}

/** See the doc comment: only iOS's native tab bar looks for the scroll view. */
const CONTENT_FIRST = Platform.OS === 'ios';

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentFirst: { flexDirection: 'column-reverse' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.small,
  },
  // flex:1 on both sides keeps a short title exactly centred. `minWidth` is what
  // stops a long one from collapsing them: with a zero flex-basis they shrank to
  // nothing and the title drew straight over the drawer button.
  headerSide: {
    flex: 1,
    minWidth: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
  },
  headerSideRight: { justifyContent: 'flex-end' },
  headerRightContent: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  // flexShrink lets the title give way to the sides instead of overrunning them.
  headerTitle: {
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 20,
    textAlign: 'center',
    flexShrink: 1,
  },
  // Same 40x40 hit area as SidebarMenuButton, so swapping the two does not
  // shift the title.
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  searchHeader: { gap: spacing.small },
  searchField: { flex: 1 },
  cancel: { fontFamily: BODY_FONT, fontSize: 16 },
});
