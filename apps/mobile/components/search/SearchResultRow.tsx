import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { resolveWebUrl } from '../../services/webOrigin';
import { BODY_FONT, borderRadius, spacing } from '../../theme';

import { snippetParts } from './searchSnippet';

/**
 * One row of the app search: a tile with the kind's icon, the title, and one
 * line of excerpt with the hit in bold. A thumbnail, if the hit has one, sits
 * at the trailing edge.
 */
export function SearchResultRow({
  icon,
  title,
  snippet,
  query,
  thumbnailUrl,
  onPress,
}: {
  icon: IoniconsIconName;
  title: string;
  snippet: string | null;
  query: string;
  thumbnailUrl?: string | null;
  onPress: () => void;
}) {
  const theme = useTheme();
  const thumb = resolveWebUrl(thumbnailUrl);
  const parts = snippet ? snippetParts(snippet, query) : [];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.surface }]}
    >
      <View style={[styles.tile, { borderColor: theme.border }]}>
        <Ionicons name={icon} size={22} color={theme.text} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        {parts.length ? (
          <Text style={[styles.snippet, { color: theme.textSecondary }]} numberOfLines={1}>
            {parts.map((part, i) =>
              part.match ? (
                <Text key={i} style={[styles.match, { color: theme.text }]}>
                  {part.text}
                </Text>
              ) : (
                part.text
              )
            )}
          </Text>
        ) : null}
      </View>
      {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  title: { fontFamily: BODY_FONT, fontSize: 16 },
  snippet: { fontFamily: BODY_FONT, fontSize: 14, marginTop: 2 },
  match: { fontWeight: '700' },
  thumb: { width: 44, height: 44, borderRadius: borderRadius.medium },
});
