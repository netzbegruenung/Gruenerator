import { useUserProfileStore } from '@gruenerator/chat/stores';
import { useRouter, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { borderRadius, spacing, typography } from '../../theme';
import { getToolTheme } from '../../theme/toolTheme';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { WORKPLACE_TOOLS } from '../tools/toolsConfig';

import { FormatSymbol } from './formatSymbols';
import { useOpenStudioFormat, type AppTile } from './studioFormatsApp';

const BOX = 88;
const TILE_WIDTH = 104;

/** The symbol's height so that it fits the square box in the format's proportions. */
function symbolHeight([width, height]: readonly [number, number]): number {
  return width > height ? Math.round((BOX * height) / width) : BOX;
}

/**
 * „Neu erstellen": web's format strip on the phone — one tile per format the
 * app can start, in the format's proportions, the name underneath. Scrolls
 * sideways like web's. After the formats come the app's two Studio tools that
 * are not a format (Profilbild, Sticker & Hintergründe), each on its tool tile.
 */
export function FormatStrip({ tiles }: { tiles: AppTile[] }) {
  const theme = useTheme();
  const open = useOpenStudioFormat();
  const router = useRouter();
  const isDark = useColorScheme() === 'dark';
  const locale = useUserProfileStore((s) => s.locale) === 'de-AT' ? 'de-AT' : 'de-DE';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      accessibilityLabel="Neu erstellen"
    >
      {tiles.map((entry) => {
        const { tile } = entry;
        const height = symbolHeight(tile.ratio);
        return (
          <Pressable
            key={tile.id}
            onPress={() => open(entry)}
            accessibilityRole="button"
            accessibilityLabel={`${tile.title}, ${tile.detail}`}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <View style={styles.box}>
              <View style={[styles.sheet, { borderColor: theme.border }]}>
                {entry.format ? (
                  <FormatSymbol id={entry.format.id} locale={locale} height={height} />
                ) : (
                  // A tile newer than this build has no drawing: a blank sheet in its proportions.
                  <View
                    style={{
                      height,
                      width: (height * tile.ratio[0]) / tile.ratio[1],
                      backgroundColor: theme.surface,
                    }}
                  />
                )}
              </View>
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
    width: BOX,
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
  sheet: {
    overflow: 'hidden',
    borderRadius: borderRadius.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: {
    ...typography.caption,
    textAlign: 'center',
  },
});
