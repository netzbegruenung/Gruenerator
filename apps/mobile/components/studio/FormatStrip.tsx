import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { borderRadius, spacing, typography } from '../../theme';
import { getToolTheme } from '../../theme/toolTheme';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { WORKPLACE_TOOLS } from '../tools/toolsConfig';

import { formatIcon } from './formatIcons';
import { useOpenStudioFormat, type AppTile } from './studioFormatsApp';

const BOX = 88;
const TILE_WIDTH = 104;
/** The icons are drawn on 120 × 92; shown whole, so the names stay on one line. */
const ICON_HEIGHT = Math.round((TILE_WIDTH * 92) / 120);

/**
 * „Neu erstellen": web's format strip on the phone — one tile per format the
 * app can start, the name underneath. Scrolls
 * sideways like web's. After the formats comes the app's Studio tool that is
 * not a format (Sticker & Hintergründe), on its tool tile.
 */
export function FormatStrip({ tiles }: { tiles: AppTile[] }) {
  const theme = useTheme();
  const open = useOpenStudioFormat();
  const router = useRouter();
  const isDark = useColorScheme() === 'dark';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      accessibilityLabel="Neu erstellen"
    >
      {tiles.map((entry) => {
        const { tile } = entry;
        const icon = entry.format && formatIcon(entry.format.id);
        return (
          <Pressable
            key={tile.id}
            onPress={() => open(entry)}
            accessibilityRole="button"
            accessibilityLabel={`${tile.title}, ${tile.detail}`}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <View style={styles.box}>
              {icon ? (
                <Image source={icon} style={styles.icon} contentFit="contain" />
              ) : (
                // A tile newer than this build has no drawing: a blank sheet.
                <View
                  style={[
                    styles.sheet,
                    { borderColor: theme.border, backgroundColor: theme.surface },
                  ]}
                />
              )}
            </View>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
              {tile.title}
            </Text>
          </Pressable>
        );
      })}
      {WORKPLACE_TOOLS.map((tool) => {
        const tone = getToolTheme(tool.id, isDark);
        return (
          <Pressable
            key={tool.id}
            onPress={() => router.push(tool.route as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${tool.title}, ${tool.description}`}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <View style={styles.box}>
              <View style={[styles.toolSheet, { backgroundColor: tone.tile }]}>
                <MenuIcon name={tool.icon} size={34} color={tone.icon} />
              </View>
            </View>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
              {tool.title}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: {
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
  },
  tile: {
    width: TILE_WIDTH,
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingVertical: spacing.xxsmall,
  },
  pressed: {
    opacity: 0.7,
  },
  box: {
    width: TILE_WIDTH,
    height: BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolSheet: {
    width: BOX,
    height: BOX,
    borderRadius: borderRadius.large,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: TILE_WIDTH,
    height: ICON_HEIGHT,
  },
  sheet: {
    width: ICON_HEIGHT,
    height: ICON_HEIGHT,
    borderRadius: borderRadius.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: {
    ...typography.caption,
    textAlign: 'center',
  },
});
