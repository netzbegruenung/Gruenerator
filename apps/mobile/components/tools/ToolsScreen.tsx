import { useActionSheet } from '@expo/react-native-action-sheet';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { useMonitorLocale } from '../../hooks/monitor/monitorLocale';
import { useStudioTools } from '../../hooks/useStudioTools';
import { useToolTiles } from '../../hooks/useToolTiles';
import { useToolFavoritesStore } from '../../stores/toolFavoritesStore';
import {
  borderRadius,
  colors,
  darkTheme,
  lightTheme,
  spacing,
  BODY_FONT,
  HEADING_FONT_SEMIBOLD,
} from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { getToolTheme } from '../../theme/toolTheme';
import { route } from '../../types/routes';
import { NeutralBackdrop } from '../common/NeutralBackdrop';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { ScreenScaffold } from '../navigation/ScreenScaffold';
import { WissenHeadlines } from '../wissen/WissenHeadlines';

import { isLinkTool, type WorkplaceTool } from './toolsConfig';

/**
 * The Tools tab: the headline slider from the old Wissen page on top (it opens
 * the Briefing), then one grid of big tiles, title on top and the tool's own icon
 * beneath it. Parteitage (admins only) comes first, then Marktplatz,
 * Übersetzer, Sites (admins) and the Doku and newsletter links, which open in
 * the in-app browser. A long press pins a tool into the drawer; links cannot
 * be pinned, the drawer only opens app screens.
 */
export function ToolsScreen() {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const router = useRouter();
  const { showActionSheetWithOptions } = useActionSheet();
  const monitorLocale = useMonitorLocale();
  const tools = [...useStudioTools(), ...useToolTiles()];
  const favorites = useToolFavoritesStore((s) => s.favorites);
  const toggleFavorite = useToolFavoritesStore((s) => s.toggleFavorite);

  const open = (tool: WorkplaceTool) => {
    if (isLinkTool(tool)) void WebBrowser.openBrowserAsync(tool.href);
    else router.push(tool.route as Href);
  };

  const showMenu = (tool: WorkplaceTool) => {
    void Haptics.selectionAsync();
    const pinned = favorites.includes(tool.id);
    const options = [
      pinned ? 'Aus der Seitenleiste lösen' : 'In der Seitenleiste anheften',
      'Abbrechen',
    ];
    showActionSheetWithOptions({ title: tool.title, options, cancelButtonIndex: 1 }, (i) => {
      if (i === 0) toggleFavorite(tool.id);
    });
  };

  return (
    <ScreenScaffold title="Tools" backdrop={<NeutralBackdrop tone="white" />}>
      <ScrollView contentContainerStyle={styles.content}>
        <WissenHeadlines
          locale={monitorLocale}
          onOpenBriefing={() => router.push(route('/(focused)/briefing'))}
        />
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Zum Anheften gedrückt halten
        </Text>
        <View style={styles.grid}>
          {tools.map((tool) => {
            const tone = getToolTheme(tool.id, isDark);
            const link = isLinkTool(tool);
            const pinned = favorites.includes(tool.id);
            return (
              <Pressable
                key={tool.id}
                onPress={() => open(tool)}
                onLongPress={link ? undefined : () => showMenu(tool)}
                accessibilityRole={link ? 'link' : 'button'}
                accessibilityLabel={pinned ? `${tool.title}, angeheftet` : tool.title}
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
                <View style={styles.tileHead}>
                  <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
                    {tool.title}
                  </Text>
                  {link ? (
                    <Ionicons name="open-outline" size={16} color={theme.textSecondary} />
                  ) : pinned ? (
                    <Ionicons name="pin" size={16} color={tone.icon} />
                  ) : null}
                </View>
                <View style={[styles.icon, { backgroundColor: tone.tile }]}>
                  <MenuIcon name={tool.icon} size={26} color={tone.icon} />
                </View>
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  // Two columns: half the row minus half the gap.
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 128,
    justifyContent: 'space-between',
    padding: spacing.medium,
    borderRadius: borderRadius.xlarge,
    borderWidth: StyleSheet.hairlineWidth,
    // On the white page the tiles stand off by a soft shadow, not the border alone.
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xxsmall },
  title: { flex: 1, fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 18 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
