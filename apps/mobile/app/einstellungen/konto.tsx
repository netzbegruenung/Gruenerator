import { useAuth } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CARD_SHADOW } from '../../components/common/CardSection';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { settingsHref } from '../../components/settings/openSettings';
import {
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';
import { useTheme } from '../../hooks/useTheme';
import { logout } from '../../services/auth';
import { BODY_FONT, HEADING_FONT_SEMIBOLD } from '../../theme';

/**
 * Name, Benutzername und E-Mail kommen aus dem Grünen Login und werden dort
 * geändert, deshalb stehen sie hier nur zum Lesen. Das Bild ist der Avatar,
 * „Profilbild ändern“ führt zu dessen Auswahl.
 */
export default function KontoScreen() {
  const theme = useTheme();
  const { user, isLoggingOut } = useAuth();
  if (!user) return null;

  return (
    <SettingsScreen title="Konto">
      <View style={styles.hero}>
        <ProfileAvatar
          userId={user.id}
          displayName={user.display_name}
          email={user.email}
          size={88}
        />
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
          {user.display_name || user.email}
        </Text>
      </View>
      <SettingsSection bare>
        <View style={styles.center}>
          <SettingsPill
            label="Profilbild ändern"
            onPress={() => router.push(settingsHref('avatar'))}
          />
        </View>
      </SettingsSection>

      <SettingsSection title="Angaben" note={getSettingsEntry('allgemein.konto').description}>
        <SettingsRow
          icon="person-outline"
          title="Name"
          value={user.display_name || '—'}
          control={{ kind: 'none' }}
        />
        {user.username ? (
          <SettingsRow
            icon="at-outline"
            title="Benutzername"
            value={user.username}
            control={{ kind: 'none' }}
          />
        ) : null}
        <SettingsRow
          icon="mail-outline"
          title="E-Mail"
          value={user.email}
          control={{ kind: 'none' }}
        />
      </SettingsSection>

      <SettingsSection>
        <SettingsRow
          title={isLoggingOut ? 'Wird abgemeldet…' : 'Abmelden'}
          action="default"
          disabled={isLoggingOut}
          onPress={() => void logout()}
        />
        <SettingsRow
          title="Konto löschen"
          action="destructive"
          onPress={() => router.push(settingsHref('konto-loeschen'))}
        />
      </SettingsSection>
    </SettingsScreen>
  );
}

function SettingsPill({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: theme.card },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.pillText, { color: theme.textGreen }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10 },
  name: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
  },
  center: { alignItems: 'center' },
  pill: {
    boxShadow: CARD_SHADOW,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    justifyContent: 'center',
  },
  pillText: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
