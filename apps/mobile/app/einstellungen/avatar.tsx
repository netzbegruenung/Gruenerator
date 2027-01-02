import { GRUENERATOR_FRIENDS, getRobotAvatarUrl } from '@gruenerator/shared/avatar';
import { useAuth } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { CARD_SHADOW } from '../../components/common/CardSection';
import {
  SettingsFootnote,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';
import { useTheme } from '../../hooks/useTheme';
import { colors, BODY_FONT } from '../../theme';

// Robot avatar 10 ("Wolki") is unlocked via a Wolke connection, which isn't
// available on mobile — so the picker offers the rest.
const PICKABLE_FRIENDS = GRUENERATOR_FRIENDS.filter((friend) => friend.unlock !== 'wolke');

export default function AvatarScreen() {
  const theme = useTheme();
  const { user } = useAuth();
  const updateAvatar = useAuthStore((s) => s.updateAvatar);
  if (!user) return null;

  return (
    <SettingsScreen title={getSettingsEntry('friends.avatar').title}>
      <SettingsFootnote>{getSettingsEntry('friends.avatar').description ?? ''}</SettingsFootnote>
      <SettingsSection
        bare
        note="Wolki gibt es nur mit einer verbundenen Wolke — das richtest du am Rechner ein."
      >
        <View
          style={styles.grid}
          accessibilityRole="radiogroup"
          accessibilityLabel={getSettingsEntry('friends.avatar').title}
        >
          {PICKABLE_FRIENDS.map((friend) => {
            const selected = String(friend.id) === user.avatar_robot_id;
            return (
              <View
                key={friend.id}
                style={[styles.halo, selected && { borderColor: theme.textGreen }]}
              >
                <Pressable
                  onPress={() => {
                    if (!selected) {
                      void updateAvatar(String(friend.id)).catch(() => {
                        Alert.alert('Fehler', 'Friend konnte nicht gespeichert werden.');
                      });
                    }
                    router.back();
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={friend.name}
                  accessibilityHint={friend.tagline}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.card,
                    { backgroundColor: theme.card },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.plate}>
                    <Image
                      source={{ uri: getRobotAvatarUrl(friend.id) }}
                      style={styles.image}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      recyclingKey={String(friend.id)}
                    />
                  </View>
                  <Text
                    style={[styles.name, { color: theme.text }, selected && styles.nameSelected]}
                    numberOfLines={1}
                  >
                    {friend.name}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </SettingsSection>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  // The design's ring sits outside the card with a gap of page colour between.
  halo: {
    width: '48.5%',
    padding: 3,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  card: {
    boxShadow: CARD_SHADOW,
    alignItems: 'center',
    gap: 12,
    paddingTop: 22,
    paddingBottom: 16,
    paddingHorizontal: 12,
    borderRadius: 26,
    borderCurve: 'continuous',
  },
  plate: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: colors.primary[50],
  },
  image: { width: '100%', height: '100%' },
  name: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 22 },
  nameSelected: { fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
