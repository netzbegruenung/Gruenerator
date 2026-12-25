import { useActionSheet } from '@expo/react-native-action-sheet';
import * as Haptics from 'expo-haptics';
import { useRouter, useScrollToTop, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type ScrollViewInstance,
} from 'react-native';

import { useMonitorLocale } from '../../hooks/monitor/monitorLocale';
import { useStudioTools } from '../../hooks/useStudioTools';
import { useToolTiles } from '../../hooks/useToolTiles';
import {
  isPinnableTab,
  MAX_TAB_SLOTS,
  pinnableTab,
  useTabBarStore,
} from '../../stores/tabBarStore';
import { useToolFavoritesStore } from '../../stores/toolFavoritesStore';
import { colors, darkTheme, lightTheme, spacing, BODY_FONT, HEADING_FONT_BOLD } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { route } from '../../types/routes';
import { useNeutralPageColor } from '../common/NeutralBackdrop';
import { placeIcon } from '../icons/TabIcons';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { ScreenScaffold } from '../navigation/ScreenScaffold';
import { WissenHeadlines } from '../wissen/WissenHeadlines';

import { isLinkTool, PLACE_TILES, type WorkplaceTool } from './toolsConfig';

/**
 * White tiles, every glyph in eucalyptus, the app's secondary green and the
 * Tools tab's own pill — one colour for the whole grid.
 */
const GLYPH = { light: colors.secondary[600], dark: colors.secondary[300] };

/**
 * The Tools tab: the headline slider from the old Wissen page on top (it opens
 * the Briefing), then one grid of big tiles, title on top and the tool's own icon
 * beneath it. Projekte and the Workplace come first (they are tabs, unless a
 * tool took their place), then Parteitage (admins only), then Marktplatz,
 * Übersetzer, Sites (admins) and the Doku and newsletter links, which open in
 * the in-app browser. A long press pins a tile to the tab bar
 * (`stores/tabBarStore`) or into the drawer; links cannot be pinned.
 */
export function ToolsScreen() {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const glyph = isDark ? GLYPH.dark : GLYPH.light;
  const router = useRouter();
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const pageColor = useNeutralPageColor('grey');
  const { showActionSheetWithOptions } = useActionSheet();
  const monitorLocale = useMonitorLocale();
  const tools = [...PLACE_TILES, ...useStudioTools(), ...useToolTiles()];
  const favorites = useToolFavoritesStore((s) => s.favorites);
  const toggleFavorite = useToolFavoritesStore((s) => s.toggleFavorite);
  const slots = useTabBarStore((s) => s.slots);
  const pin = useTabBarStore((s) => s.pin);
  const unpin = useTabBarStore((s) => s.unpin);

  const inBar = (id: string) => isPinnableTab(id) && slots.includes(id);
  const isPlace = (id: string) => PLACE_TILES.some((t) => t.id === id);

  // A tool on the bar opens as its tab; Projekte and the Workplace always do,
  // they are tabs. Everything else is pushed above the bar, with a way back.
  const open = (tool: WorkplaceTool) => {
    if (isLinkTool(tool)) void WebBrowser.openBrowserAsync(tool.href);
    else if (isPinnableTab(tool.id) && (inBar(tool.id) || isPlace(tool.id)))
      router.navigate(`/${pinnableTab(tool.id).route}` as Href);
    else router.push(tool.route as Href);
  };

  // A free place takes the tool; with both taken, the menu names the tab it
  // would replace. One sheet only: the action sheet drops a second sheet
  // opened from the first one's callback.
  const showMenu = (tool: WorkplaceTool) => {
    void Haptics.selectionAsync();
    const actions: { label: string; run: () => void }[] = [];
    if (isPinnableTab(tool.id)) {
      const id = tool.id;
      if (inBar(id)) actions.push({ label: 'Von der Tableiste lösen', run: () => unpin(id) });
      else if (slots.length < MAX_TAB_SLOTS)
        actions.push({ label: 'An die Tableiste anheften', run: () => pin(id) });
      else
        for (const slot of slots)
          actions.push({
            label: `Statt ${pinnableTab(slot).label} anheften`,
            run: () => pin(id, slot),
          });
    }
    if (!isPlace(tool.id)) {
      actions.push({
        label: favorites.includes(tool.id)
          ? 'Aus der Seitenleiste lösen'
          : 'In der Seitenleiste anheften',
        run: () => toggleFavorite(tool.id),
      });
    }
    const options = [...actions.map((a) => a.label), 'Abbrechen'];
    showActionSheetWithOptions(
      { title: tool.title, options, cancelButtonIndex: actions.length },
      (i) => {
        if (i != null && i < actions.length) actions[i].run();
      }
    );
  };

  return (
    <ScreenScaffold title="Tools" pageColor={pageColor}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
        <WissenHeadlines
          locale={monitorLocale}
          onOpenBriefing={() => router.push(route('/(focused)/briefing'))}
        />
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Zum Anheften gedrückt halten
        </Text>
        <View style={styles.grid}>
          {tools.map((tool) => {
            const link = isLinkTool(tool);
            const pinned = inBar(tool.id);
            return (
              <Pressable
                key={tool.id}
                onPress={() => open(tool)}
                onLongPress={link ? undefined : () => showMenu(tool)}
                accessibilityRole={link ? 'link' : 'button'}
                accessibilityLabel={pinned ? `${tool.title}, in der Tableiste` : tool.title}
                accessibilityHint={tool.description}
                accessibilityActions={link ? undefined : [{ name: 'longpress', label: 'Anheften' }]}
                onAccessibilityAction={() => showMenu(tool)}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    transform: [{ scale: pressed ? 0.97 : 1 }],
                  },
                ]}
              >
                <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
                  {tool.title}
                </Text>
                {placeIcon(tool.id, 34, glyph) ?? (
                  <MenuIcon name={tool.icon} size={34} color={glyph} />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </ScreenScaffold>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    paddingBottom: spacing.xxlarge,
    gap: spacing.medium,
  },
  hint: { fontFamily: BODY_FONT, fontSize: 14, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.medium },
  // Two columns: half the row minus half the gap. White on the grey page, set off
  // by a hairline only — no shadow, no field behind the glyph.
  tile: {
    flexBasis: '45%',
    flexGrow: 1,
    minHeight: 136,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.large,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
});
