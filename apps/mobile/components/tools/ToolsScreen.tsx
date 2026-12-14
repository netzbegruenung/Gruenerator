import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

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
  HEADING_FONT_BOLD,
  HEADING_FONT_SEMIBOLD,
} from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { getToolTheme } from '../../theme/toolTheme';
import { NeutralBackdrop } from '../common/NeutralBackdrop';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { ScreenScaffold } from '../navigation/ScreenScaffold';

import { isLinkTool, type WorkplaceTool } from './toolsConfig';

/**
 * The Tools tab: every tool in three groups. „Erstellen" are the Studio tools
 * the Workplace does not start (Profilbild, Sticker, Parteitage for admins;
 * Reel and the Video-Editor are its format tiles); a star puts
 * one into the drawer. „Werkzeuge" are Wissen, Marktplatz, Übersetzer, Scanner
 * and, for admins, Sites. „Mehr" are the Doku and the newsletter, public pages
 * that open in the in-app browser.
 */
export function ToolsScreen() {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const router = useRouter();
  const studioTools = useStudioTools();
  const tiles = useToolTiles();
  const favorites = useToolFavoritesStore((s) => s.favorites);
  const toggleFavorite = useToolFavoritesStore((s) => s.toggleFavorite);

  const groups: { title: string; tools: WorkplaceTool[]; starrable: boolean }[] = [
    { title: 'Erstellen', tools: studioTools, starrable: true },
    { title: 'Werkzeuge', tools: tiles.filter((t) => !isLinkTool(t)), starrable: false },
    { title: 'Mehr', tools: tiles.filter(isLinkTool), starrable: false },
  ];

  const open = (tool: WorkplaceTool) => {
    if (isLinkTool(tool)) void WebBrowser.openBrowserAsync(tool.href);
    else router.push(tool.route as Href);
  };
  const toggle = (tool: WorkplaceTool) => {
    void Haptics.selectionAsync();
    toggleFavorite(tool.id);
  };

  return (
    <ScreenScaffold title="Tools" backdrop={<NeutralBackdrop />}>
      <ScrollView contentContainerStyle={styles.content}>
        {groups.map((group) =>
          group.tools.length === 0 ? null : (
            <View key={group.title} style={styles.group}>
              <Text accessibilityRole="header" style={[styles.groupTitle, { color: theme.text }]}>
                {group.title}
              </Text>
              <View style={[styles.card, { backgroundColor: theme.card }]}>
                {group.tools.map((tool) => {
                  const tone = getToolTheme(tool.id, isDark);
                  const isFavorite = favorites.includes(tool.id);
                  return (
                    <View key={tool.id} style={styles.row}>
                      <Pressable
                        onPress={() => open(tool)}
                        accessibilityRole={isLinkTool(tool) ? 'link' : 'button'}
                        accessibilityHint={tool.description}
                        style={({ pressed }) => [
                          styles.rowMain,
                          { backgroundColor: pressed ? theme.surface : 'transparent' },
                        ]}
                      >
                        <View style={[styles.rowIcon, { backgroundColor: tone.tile }]}>
                          <MenuIcon name={tool.icon} size={22} color={tone.icon} />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={[styles.rowTitle, { color: theme.text }]}>{tool.title}</Text>
                          <Text style={[styles.rowDesc, { color: theme.textSecondary }]}>
                            {tool.description}
                          </Text>
                        </View>
                      </Pressable>
                      {/* Beside the row, not inside it: a nested pressable swallows the
                          outer press on Android. */}
                      {isLinkTool(tool) ? (
                        <View style={styles.trailing}>
                          <Ionicons name="open-outline" size={18} color={theme.textSecondary} />
                        </View>
                      ) : group.starrable ? (
                        <Pressable
                          onPress={() => toggle(tool)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={
                            isFavorite
                              ? `${tool.title} nicht mehr in der Seitenleiste`
                              : `${tool.title} in die Seitenleiste`
                          }
                          style={styles.trailing}
                        >
                          <Ionicons
                            name={isFavorite ? 'star' : 'star-outline'}
                            size={20}
                            color={isFavorite ? colors.secondary[500] : theme.textSecondary}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          )
        )}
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
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
    gap: spacing.large,
  },
  group: { gap: spacing.xsmall },
  groupTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18, paddingHorizontal: spacing.xxsmall },
  card: { borderRadius: borderRadius.large, paddingVertical: spacing.xxsmall },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xxsmall },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingVertical: spacing.xsmall,
    paddingHorizontal: spacing.xsmall,
    borderRadius: borderRadius.medium,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 16 },
  rowDesc: { fontFamily: BODY_FONT, fontSize: 13, marginTop: 1 },
  trailing: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
