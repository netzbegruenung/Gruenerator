import { requestDailyBriefingNow } from '@gruenerator/chat';
import { FRIENDS, friendSvgXml } from '@gruenerator/shared/agents';
import { GRUENERATOR_FRIENDS, getRobotAvatarUrl } from '@gruenerator/shared/avatar';
import { useAuth } from '@gruenerator/shared/hooks';
import { type UserRole } from '@gruenerator/shared/roles';
import { NOTIFICATION_LEVEL_OPTIONS, getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { AppUpdateRow } from '../../components/settings/AppUpdateRow';
import {
  friendSettingsHref,
  settingsHref,
  type SettingsPage,
} from '../../components/settings/openSettings';
import { LOCALE_LABELS, THEME_LABELS, type Locale } from '../../components/settings/settingsLabels';
import {
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';
import { useChatBackground } from '../../hooks/useChatBackground';
import { useFriends } from '../../hooks/useFriends';
import { useNotificationLevel } from '../../hooks/useNotificationLevel';
import { useTheme } from '../../hooks/useTheme';
import { fetchRoles } from '../../services/roles';
import { openStoreReviewPage } from '../../services/storeReview';
import { usePreferencesStore } from '../../stores/preferencesStore';
import { HEADING_FONT_SEMIBOLD, BODY_FONT } from '../../theme';
import { route } from '../../types/routes';

const IOS = Platform.OS === 'ios';

/**
 * Counts only the explicit overrides. The OS may be reducing motion on its own,
 * but claiming "1 aktiviert" for a switch the user never touched would be a lie
 * about their own settings.
 */
function accessibilitySummary(reduceMotion?: boolean, reduceTransparency?: boolean): string {
  const count = Number(reduceMotion ?? false) + Number(reduceTransparency ?? false);
  return count === 0 ? 'Wie System' : `${count} aktiviert`;
}

export default function EinstellungenScreen() {
  const { user } = useAuth();
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const chatBackground = useChatBackground();
  // Rows only for people the server lets in (FRIENDS_ADMIN_ONLY answers 404).
  const friends = useFriends().data ?? null;
  const { level } = useNotificationLevel();
  const [roles, setRoles] = useState<UserRole[] | null>(null);

  // On focus, not on mount: a role changed on the web shows up when the page
  // is opened again.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchRoles().then((next) => {
        if (active) setRoles(next);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  if (!user) return null;

  const open = (page: SettingsPage) => router.push(settingsHref(page));
  const locale = (user.locale ?? 'de-DE') as Locale;
  // Roles can only be created on the web; without any the row would open a
  // page that shows nothing and offers no way to fill it.
  const roleCount = roles?.length ?? 0;
  const avatar = GRUENERATOR_FRIENDS.find((f) => String(f.id) === user.avatar_robot_id) ?? null;
  const levelLabel =
    level === 'custom'
      ? 'Individuell'
      : (NOTIFICATION_LEVEL_OPTIONS.find((o) => o.value === level)?.label ?? null);
  const firstName = user.display_name?.split(' ')[0] || user.display_name || 'Dein Konto';

  return (
    <SettingsScreen title="Einstellungen">
      <ProfileCard
        userId={user.id}
        name={firstName}
        displayName={user.display_name}
        email={user.email}
        onPress={() => open('konto')}
      />

      <SettingsSection title="Dein Grünerator">
        <SettingsRow
          icon="happy-outline"
          title={getSettingsEntry('friends.avatar').title}
          value={IOS ? null : (avatar?.name ?? null)}
          trailing={
            IOS && avatar ? (
              <Image
                source={{ uri: getRobotAvatarUrl(avatar.id) }}
                style={styles.thumb}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            ) : null
          }
          onPress={() => open('avatar')}
        />
        {roleCount > 0 ? (
          <SettingsRow
            icon="ribbon-outline"
            title={getSettingsEntry('personalisierung.rollen').title}
            value={IOS ? String(roleCount) : `${roleCount} ${roleCount === 1 ? 'Rolle' : 'Rollen'}`}
            onPress={() => open('rollen')}
          />
        ) : null}
      </SettingsSection>

      <SettingsSection
        title="Im Chat"
        note={IOS ? 'Das Tagesbriefing erscheint beim ersten Besuch am Tag.' : null}
      >
        <SettingsRow
          icon="sunny-outline"
          title={getSettingsEntry('tagesbriefing.schalter').title}
          value={IOS ? null : 'Beim ersten Besuch am Tag'}
          control={{
            kind: 'switch',
            value: user.proactive_briefing_enabled === true,
            onChange: (value) => {
              void updateProfile({ proactive_briefing_enabled: value })
                .then(() => {
                  if (value) requestDailyBriefingNow();
                })
                .catch(() => {
                  Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
                });
            },
          }}
        />
        {friends
          ? FRIENDS.map((friend) => {
              const summary = friends.find((f) => f.id === friend.id);
              return (
                <SettingsRow
                  key={friend.id}
                  leading={<SvgXml xml={friendSvgXml(friend.id)} width={32} height={32} />}
                  title={friend.title}
                  value={
                    summary?.proactive === false
                      ? IOS
                        ? 'Aus'
                        : 'Meldet sich nicht von selbst'
                      : IOS
                        ? 'Automatisch'
                        : 'Meldet sich automatisch'
                  }
                  onPress={() => router.push(friendSettingsHref(friend.id))}
                />
              );
            })
          : null}
      </SettingsSection>

      <SettingsSection title="App">
        <SettingsRow
          icon="contrast-outline"
          title="Darstellung"
          value={
            IOS ? THEME_LABELS[themeMode] : `${THEME_LABELS[themeMode]}, ${chatBackground.label}`
          }
          onPress={() => open('darstellung')}
        />
        <SettingsRow
          icon="globe-outline"
          title={getSettingsEntry('allgemein.sprache').title}
          value={LOCALE_LABELS[locale]}
          onPress={() => open('region')}
        />
        <SettingsRow
          icon="accessibility-outline"
          title="Bedienungshilfen"
          value={accessibilitySummary(user.reduce_motion, user.reduce_transparency)}
          onPress={() => open('bedienungshilfen')}
        />
        <SettingsRow
          icon="notifications-outline"
          title="Benachrichtigungen"
          value={levelLabel}
          onPress={() => open('benachrichtigungen')}
        />
        <SettingsRow
          icon="shield-checkmark-outline"
          title="Datenschutz"
          value={
            IOS
              ? null
              : user.ai_consent_at != null
                ? 'KI-Einwilligung erteilt'
                : 'KI-Einwilligung ausstehend'
          }
          onPress={() => open('datenschutz')}
        />
      </SettingsSection>

      <SettingsSection title="Über die App">
        <SettingsRow
          icon="school-outline"
          title="Einführung erneut ansehen"
          onPress={() => {
            // Leave the settings first: pushed from inside their modal, the
            // onboarding would open within it.
            router.back();
            router.push(route('/(auth)/onboarding'));
          }}
        />
        <SettingsRow
          icon="star-outline"
          title="Grünerator bewerten"
          control={{ kind: 'external' }}
          onPress={() => void openStoreReviewPage()}
        />
        <AppUpdateRow />
      </SettingsSection>
    </SettingsScreen>
  );
}

/** The person at the top: their picture, first name and the way into Konto. */
function ProfileCard({
  userId,
  name,
  displayName,
  email,
  onPress,
}: {
  userId: string;
  name: string;
  displayName?: string | null;
  email?: string | null;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, Konto und Profil`}
      style={({ pressed }) => [
        styles.profile,
        { backgroundColor: theme.card },
        pressed && styles.pressed,
      ]}
    >
      <ProfileAvatar
        userId={userId}
        displayName={displayName}
        email={email ?? undefined}
        size={52}
      />
      <View style={styles.profileText}>
        <Text style={[styles.profileName, { color: theme.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.profileHint, { color: theme.textSecondary }]}>Konto und Profil</Text>
      </View>
      {IOS ? <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: IOS ? 26 : 28,
    borderCurve: 'continuous',
  },
  profileText: { flex: 1, gap: 1 },
  profileName: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: IOS ? 19 : 20,
    lineHeight: 25,
  },
  profileHint: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    lineHeight: 20,
  },
  thumb: { width: 30, height: 30, borderRadius: 15 },
  pressed: { opacity: 0.6 },
});
