import { type ConventionSpeechPublic } from '@gruenerator/contracts';
import { speechDisplayPlace, speechPersonName } from '@gruenerator/shared/utils';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { apiMediaSource } from '../../services/apiMedia';
import { BODY_FONT, borderRadius, colors, spacing } from '../../theme';

interface SpeechTileProps {
  speech: ConventionSpeechPublic;
  token: string | null;
  onPress: (speechId: string) => void;
}

/** Eine Person auf ihrem Platz: Foto, Platz oben links, Name und Kreisverband darunter. */
export function SpeechTile({ speech, token, onPress }: SpeechTileProps) {
  const theme = useTheme();
  const place = speechDisplayPlace(speech);
  const name = speechPersonName(speech);
  const label = [place === null ? null : `Platz ${place}`, name, speech.kv]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      onPress={() => onPress(speech.id)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.photo, { backgroundColor: theme.surface }]}>
        <Image
          source={apiMediaSource(speech.posterSmallUrl ?? speech.posterUrl, token)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={{ top: '8%' }}
          transition={150}
          accessible={false}
        />
        {place !== null ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{place}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
        {name}
      </Text>
      <Text style={[styles.kv, { color: theme.textSecondary }]} numberOfLines={1}>
        {speech.kv}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
  photo: {
    aspectRatio: 4 / 5,
    borderRadius: borderRadius.medium,
    overflow: 'hidden',
    marginBottom: spacing.xxsmall,
  },
  badge: {
    position: 'absolute',
    top: spacing.xsmall,
    left: spacing.xsmall,
    minWidth: 28,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.small,
    backgroundColor: colors.primary[600],
    alignItems: 'center',
  },
  badgeText: {
    fontFamily: BODY_FONT,
    fontSize: 14,
    fontWeight: '700',
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  name: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '600', lineHeight: 19 },
  kv: { fontFamily: BODY_FONT, fontSize: 13 },
});
