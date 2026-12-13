import { requestDailyBriefingNow } from '@gruenerator/chat';
import { type ChatBackground } from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import {
  GRUENERATOR_FRIENDS,
  getRobotAvatarUrl,
  type StarterElement,
} from '@gruenerator/shared/avatar';
import { useAuth } from '@gruenerator/shared/hooks';
import { AT_EBENEN, DE_EBENEN, type UserRole } from '@gruenerator/shared/roles';
import { chatBackgroundsFor, getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Alert,
  useColorScheme,
} from 'react-native';

import { useChatBackground } from '../../hooks/useChatBackground';
import { useFriends } from '../../hooks/useFriends';
import { useHiddenMembers } from '../../hooks/useHiddenMembers';
import { useTheme } from '../../hooks/useTheme';
import { logout } from '../../services/auth';
import { setChatBackground } from '../../services/chatBackground';
import { fetchRoles } from '../../services/roles';
import { usePreferencesStore, type ThemeMode } from '../../stores/preferencesStore';
import {
  SETTINGS_DETAIL_PARENT,
  useSettingsSheetStore,
  type SettingsDetail,
} from '../../stores/settingsSheetStore';
import { spacing, colors, borderRadius, BODY_FONT, HEADING_FONT_BOLD } from '../../theme';
import { chatBackgroundColor, chatBackgroundMesh, darkMesh } from '../../theme/chatBackgrounds';
import { route } from '../../types/routes';
import { BottomSheet } from '../common/BottomSheet';
import { ListGroup, ListRow } from '../common/ListRow';
import { MeshGradient } from '../common/MeshGradient';

import { AppUpdateRow } from './AppUpdateRow';
import { DeleteAccountDetail } from './DeleteAccountDetail';
import { FriendSettingsDetail } from './FriendSettingsDetail';
import { HiddenMembersDetail } from './HiddenMembersDetail';
import { NotificationsDetail } from './NotificationsDetail';

/**
 * The settings surface, whole.
 *
 * One sheet that swaps its own content, rather than a screen plus a modal per
 * picker: mixing a route push with nested bottom sheets meant three different
 * animations to reach three settings that sit one under the other. The composer's
 * "+" menu solved the same problem the same way, which is why the two look and
 * behave alike.
 *
 * Mounted once at the root, driven by `useSettingsSheetStore`, so anything that
 * wants settings just opens it — no navigation, and no second copy on a screen
 * that happens to be focused.
 */

// Robot avatar 10 ("Wolki") is unlocked via a Wolke connection, which isn't
// available on mobile — so the picker offers the rest.
const PICKABLE_FRIENDS = GRUENERATOR_FRIENDS.filter((friend) => friend.unlock !== 'wolke');

/**
 * Die Ringfarben der drei Starter, wie im Web (`FriendsTab`): sie hängen an der
 * Figur und ihrem Element, nicht an der Auswahl — die Auswahl macht den Ring nur
 * kräftiger. Deshalb stehen hier Element-Farben und keine Theme-Token; das
 * Grünerator-Grün würde Feuer, Natur und Wasser gerade wieder einebnen.
 */
const STARTER_RING: Record<StarterElement, string> = {
  feuer: '#EF4444',
  natur: '#10B981',
  wasser: '#0EA5E9',
};

type Locale = 'de-DE' | 'de-AT';

const DETAIL_TITLES: Record<SettingsDetail, string> = {
  friend: getSettingsEntry('friends.avatar').title,
  roles: getSettingsEntry('personalisierung.rollen').title,
  theme: getSettingsEntry('allgemein.aussehen').title,
  chatBackground: getSettingsEntry('hintergrund.startseite').title,
  locale: getSettingsEntry('allgemein.sprache').title,
  accessibility: 'Barrierefreiheit',
  privacy: 'Datenschutz',
  notifications: 'Benachrichtigungen',
  hiddenMembers: 'Ausgeblendete Personen',
  deleteAccount: 'Konto löschen',
  // Replaced by the friend's own title in the header.
  friendSettings: 'Friend',
  friendHour: getSettingsEntry('friends.social.uhrzeit').title,
  friendProject: getSettingsEntry('friends.social.projekt').title,
  friendLandesverband: getSettingsEntry('friends.social.landesverband').title,
};

const FRIEND_DETAILS: ReadonlySet<SettingsDetail> = new Set([
  'friendSettings',
  'friendHour',
  'friendProject',
  'friendLandesverband',
]);

const THEME_OPTIONS: readonly { value: ThemeMode; label: string; icon: IoniconsIconName }[] = [
  { value: 'system', label: 'Automatisch', icon: 'contrast-outline' },
  { value: 'light', label: 'Hell', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dunkel', icon: 'moon-outline' },
];

const THEME_LABELS: Record<ThemeMode, string> = {
  system: 'Automatisch',
  light: 'Hell',
  dark: 'Dunkel',
};

const LOCALE_OPTIONS: readonly { value: Locale; label: string }[] = [
  { value: 'de-DE', label: 'Deutschland' },
  { value: 'de-AT', label: 'Österreich' },
];

const LOCALE_LABELS: Record<Locale, string> = {
  'de-DE': 'Deutschland',
  'de-AT': 'Österreich',
};

/**
 * Counts only the explicit overrides. The OS may be reducing motion on its own,
 * but claiming "1 aktiviert" for a switch the user never touched would be a lie
 * about their own settings.
 */
function accessibilitySummary(reduceMotion?: boolean, reduceTransparency?: boolean): string {
  const count = Number(reduceMotion ?? false) + Number(reduceTransparency ?? false);
  return count === 0 ? 'Folgt dem System' : `${count} aktiviert`;
}

export function SettingsSheet() {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const chatBackgroundPreset = useChatBackground();
  const { user, isLoggingOut } = useAuth();

  const isOpen = useSettingsSheetStore((s) => s.isOpen);
  const detail = useSettingsSheetStore((s) => s.detail);
  const setDetail = useSettingsSheetStore((s) => s.setDetail);
  const close = useSettingsSheetStore((s) => s.close);
  const friendId = useSettingsSheetStore((s) => s.friendId);
  const openFriend = useSettingsSheetStore((s) => s.openFriend);
  // Rows only for people the server lets in (FRIENDS_ADMIN_ONLY answers 404).
  const friends = useFriends().data ?? null;

  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const updateLocale = useAuthStore((s) => s.updateLocale);
  const updateAvatar = useAuthStore((s) => s.updateAvatar);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const setAiConsent = useAuthStore((s) => s.setAiConsent);
  const hiddenCount = useHiddenMembers().length;

  const [roles, setRoles] = useState<UserRole[] | null>(null);

  // Read on open, not on mount: the sheet lives for the whole session, so a
  // role changed on the web app would otherwise never be picked up.
  useEffect(() => {
    if (!isOpen || !user) return;
    let active = true;
    void fetchRoles().then((next) => {
      if (active) setRoles(next);
    });
    return () => {
      active = false;
    };
  }, [isOpen, user]);

  const leave = useCallback(
    (action: () => void) => {
      close();
      action();
    },
    [close]
  );

  if (!user) return null;

  const locale = (user.locale ?? 'de-DE') as Locale;
  const chatBackground = chatBackgroundPreset;
  const hasRoles = roles !== null && roles.length > 0;
  const ebenen = locale === 'de-AT' ? AT_EBENEN : DE_EBENEN;

  const note = (text: string) => (
    <Text style={[styles.note, { color: theme.textSecondary }]}>{text}</Text>
  );

  const detailBody = (): ReactNode => {
    if (detail && FRIEND_DETAILS.has(detail)) {
      return friendId ? (
        <FriendSettingsDetail friendId={friendId} detail={detail} setDetail={setDetail} />
      ) : null;
    }

    if (detail === 'theme') {
      return (
        <ListGroup>
          {THEME_OPTIONS.map((option, i) => (
            <ListRow
              key={option.value}
              icon={option.icon}
              title={option.label}
              selected={themeMode === option.value}
              last={i === THEME_OPTIONS.length - 1}
              onPress={() => {
                void setThemeMode(option.value);
                setDetail(null);
              }}
            />
          ))}
        </ListGroup>
      );
    }

    if (detail === 'locale') {
      return (
        <ListGroup>
          {LOCALE_OPTIONS.map((option, i) => (
            <ListRow
              key={option.value}
              icon="flag-outline"
              title={option.label}
              selected={locale === option.value}
              last={i === LOCALE_OPTIONS.length - 1}
              onPress={() => {
                if (option.value !== locale) {
                  void updateLocale(option.value).catch(() => {
                    Alert.alert('Fehler', 'Region konnte nicht gespeichert werden.');
                  });
                }
                setDetail(null);
              }}
            />
          ))}
        </ListGroup>
      );
    }

    if (detail === 'chatBackground') {
      return (
        <>
          {note(getSettingsEntry('hintergrund.startseite').description ?? '')}
          <View style={styles.swatches}>
            {chatBackgroundsFor('mobile').map((preset) => {
              const color = chatBackgroundColor(preset.key);
              // The swatch previews what the screen will look like, so it follows
              // the colour scheme too — a light mesh in a dark picker would promise
              // the wrong thing.
              const light = chatBackgroundMesh(preset.key);
              const mesh = light && isDark ? darkMesh(light) : light;
              const active = preset.key === chatBackground.key;
              return (
                <Pressable
                  key={preset.key}
                  onPress={() => {
                    void setChatBackground(preset.key as ChatBackground).catch(() => {
                      Alert.alert('Fehler', 'Hintergrund konnte nicht gespeichert werden.');
                    });
                    setDetail(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={preset.label}
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: color ?? 'transparent',
                      borderColor: active ? colors.primary[600] : theme.border,
                      borderWidth: active ? 2 : StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  {/* A mesh has no single colour to reduce to, so its swatch
                      draws the real thing. Without this the three of them and
                      "Neutral" would all be the same empty ring. */}
                  {mesh && <MeshGradient mesh={mesh} id={`swatch-${preset.key}`} />}
                  {active && (
                    <Ionicons
                      name="checkmark"
                      size={18}
                      color={color || mesh ? colors.grey[900] : theme.text}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
          {note(`${chatBackground.label} — ${chatBackground.description}`)}
        </>
      );
    }

    if (detail === 'accessibility') {
      const toggle = (field: 'reduce_motion' | 'reduce_transparency') => (
        <Switch
          value={user[field] ?? false}
          onValueChange={(value) => {
            void updateProfile({ [field]: value }).catch(() => {
              Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
            });
          }}
          trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
        />
      );
      return (
        <>
          {note(
            'Diese Schalter gelten zusätzlich zu den Einstellungen deines Systems — dort Aktiviertes bleibt aktiv, auch wenn hier nichts gesetzt ist.'
          )}
          <ListGroup>
            <ListRow
              icon="pulse-outline"
              title={getSettingsEntry('barrierefreiheit.animationen').title}
              value="Weniger Bewegung in Verläufen und Übergängen"
              accessory={toggle('reduce_motion')}
            />
            <ListRow
              icon="layers-outline"
              title={getSettingsEntry('barrierefreiheit.transparenz').title}
              value="Deckt durchscheinende Flächen wie die Tab-Leiste ab"
              accessory={toggle('reduce_transparency')}
              last
            />
          </ListGroup>
        </>
      );
    }

    if (detail === 'privacy') {
      const consentAt = typeof user.ai_consent_at === 'string' ? user.ai_consent_at : null;
      return (
        <>
          {note(
            'Weil über den Grünerator politische Inhalte entstehen, können sich aus deinen Eingaben politische Meinungen ergeben — besondere Kategorien im Sinne des Art. 9 DSGVO. Die Einwilligung gilt für alle deine Geräte.'
          )}
          <ListGroup>
            <ListRow
              icon="shield-checkmark-outline"
              title={getSettingsEntry('datenschutz.ki-einwilligung').title}
              value={
                consentAt
                  ? `Erteilt am ${new Date(consentAt).toLocaleDateString('de-DE')}`
                  : 'Nicht erteilt'
              }
              valueLines={2}
              accessory={
                <Switch
                  value={consentAt != null}
                  onValueChange={(value) => {
                    void setAiConsent(value).catch(() => {
                      Alert.alert('Fehler', 'Einwilligung konnte nicht gespeichert werden.');
                    });
                  }}
                  trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
                />
              }
              last
            />
          </ListGroup>
          {note(
            'Nimmst du die Einwilligung zurück, fragen wir sofort wieder — ohne sie lassen sich die KI-Funktionen nicht nutzen.'
          )}
          <ListGroup>
            <ListRow
              icon="eye-off-outline"
              title="Ausgeblendete Personen"
              value={String(hiddenCount)}
              onPress={() => setDetail('hiddenMembers')}
              last
            />
          </ListGroup>
          <ListGroup>
            <ListRow
              icon="trash-outline"
              title="Konto löschen"
              destructive
              onPress={() => setDetail('deleteAccount')}
              last
            />
          </ListGroup>
        </>
      );
    }

    if (detail === 'notifications') {
      return <NotificationsDetail />;
    }

    if (detail === 'hiddenMembers') {
      return <HiddenMembersDetail />;
    }

    if (detail === 'deleteAccount') {
      return <DeleteAccountDetail />;
    }

    if (detail === 'friend') {
      return (
        <>
          {note(getSettingsEntry('friends.avatar').description ?? '')}
          <View style={styles.grid}>
            {PICKABLE_FRIENDS.map((friend) => {
              const id = friend.id;
              const selected = String(id) === user.avatar_robot_id;
              const ring = friend.starter ? STARTER_RING[friend.starter] : colors.primary[600];
              return (
                <Pressable
                  key={id}
                  onPress={() => {
                    if (String(id) !== user.avatar_robot_id) {
                      void updateAvatar(String(id)).catch(() => {
                        Alert.alert('Fehler', 'Friend konnte nicht gespeichert werden.');
                      });
                    }
                    setDetail(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${friend.name} auswählen`}
                  accessibilityHint={friend.tagline}
                  accessibilityState={{ selected }}
                  style={styles.option}
                >
                  <View
                    style={[
                      styles.optionPlate,
                      {
                        backgroundColor: theme.surface,
                        borderColor: ring,
                        // Ausgewählt heißt kräftiger, nicht andersfarbig: die
                        // Zuordnung Figur→Element muss den Tap überleben.
                        borderWidth: selected ? 3 : 1,
                        opacity: selected ? 1 : 0.75,
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: getRobotAvatarUrl(id) }}
                      style={styles.optionImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      recyclingKey={String(id)}
                    />
                  </View>
                  <Text
                    style={[
                      styles.optionName,
                      { color: selected ? theme.text : theme.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {friend.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {note('Wolki gibt es nur mit einer verbundenen Wolke — das richtest du am Rechner ein.')}
        </>
      );
    }

    // roles
    return (
      <>
        {note(getSettingsEntry('personalisierung.rollen').description ?? '')}
        {hasRoles && (
          <ListGroup>
            {(roles ?? []).map((role, i) => {
              const ebene = ebenen.find((e) => e.id === role.ebene);
              const subtitle = [role.gliederung, role.bundesland, role.abgeordnete]
                .filter(Boolean)
                .join(' · ');
              return (
                <ListRow
                  // Roles carry no id and two can be identical. The list is
                  // read-only and never reordered, so the index is stable here.
                  // eslint-disable-next-line react/no-array-index-key
                  key={`${role.ebene}-${role.rolle}-${i}`}
                  icon={ebene ? 'ribbon-outline' : 'pin-outline'}
                  title={role.rolle}
                  value={subtitle || null}
                  last={i === (roles?.length ?? 0) - 1}
                />
              );
            })}
          </ListGroup>
        )}
      </>
    );
  };

  return (
    <BottomSheet
      visible={isOpen}
      onClose={close}
      backgroundColor={theme.background}
      keyboardAvoiding
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => (detail ? setDetail(SETTINGS_DETAIL_PARENT[detail] ?? null) : close())}
          hitSlop={10}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel={detail ? 'Zurück' : 'Schließen'}
        >
          <Ionicons name={detail ? 'chevron-back' : 'close'} size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
          {detail === 'friendSettings'
            ? (FRIENDS.find((f) => f.id === friendId)?.title ?? DETAIL_TITLES[detail])
            : detail
              ? DETAIL_TITLES[detail]
              : 'Einstellungen'}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {detail ? (
          detailBody()
        ) : (
          <>
            {/* One continuous list. Splitting these rows into cards produced a
                stack of mostly single-row slabs whose gaps read as arbitrary. */}
            <ListGroup>
              <ListRow
                icon="happy-outline"
                title={getSettingsEntry('friends.avatar').title}
                onPress={() => setDetail('friend')}
              />
              {/* Hidden until there is something to read: roles can only be
                  created on web, so an empty row would advertise a pane that
                  shows nothing and offers no way to fill it. */}
              {hasRoles && (
                <ListRow
                  icon="ribbon-outline"
                  title={getSettingsEntry('personalisierung.rollen').title}
                  value={`${roles?.length} ${roles?.length === 1 ? 'Rolle' : 'Rollen'}`}
                  onPress={() => setDetail('roles')}
                />
              )}
              <ListRow
                icon="contrast-outline"
                title={getSettingsEntry('allgemein.aussehen').title}
                value={THEME_LABELS[themeMode]}
                onPress={() => setDetail('theme')}
              />
              <ListRow
                icon="color-palette-outline"
                title={getSettingsEntry('hintergrund.startseite').title}
                value={chatBackground.label}
                onPress={() => setDetail('chatBackground')}
              />
              <ListRow
                icon="flag-outline"
                title={getSettingsEntry('allgemein.sprache').title}
                value={LOCALE_LABELS[locale]}
                onPress={() => setDetail('locale')}
              />
              <ListRow
                icon="sunny-outline"
                title={getSettingsEntry('tagesbriefing.schalter').title}
                value="Übersicht beim ersten Besuch des Tages"
                accessory={
                  <Switch
                    value={user.proactive_briefing_enabled === true}
                    onValueChange={(value) => {
                      void updateProfile({ proactive_briefing_enabled: value })
                        .then(() => {
                          if (value) requestDailyBriefingNow();
                        })
                        .catch(() => {
                          Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
                        });
                    }}
                    trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
                  />
                }
              />
              {friends &&
                FRIENDS.map((friend) => {
                  const summary = friends.find((f) => f.id === friend.id);
                  return (
                    <ListRow
                      key={friend.id}
                      icon="megaphone-outline"
                      title={friend.title}
                      value={
                        summary?.proactive === false
                          ? 'Meldet sich nicht von selbst'
                          : 'Meldet sich von selbst'
                      }
                      onPress={() => openFriend(friend.id)}
                    />
                  );
                })}
              <ListRow
                icon="accessibility-outline"
                title="Barrierefreiheit"
                value={accessibilitySummary(user.reduce_motion, user.reduce_transparency)}
                onPress={() => setDetail('accessibility')}
              />
              <ListRow
                icon="notifications-outline"
                title="Benachrichtigungen"
                value="Push auf diesem Gerät"
                onPress={() => setDetail('notifications')}
              />
              <ListRow
                icon="shield-checkmark-outline"
                title="Datenschutz"
                value={
                  user.ai_consent_at != null
                    ? 'KI-Einwilligung erteilt'
                    : 'KI-Einwilligung ausstehend'
                }
                onPress={() => setDetail('privacy')}
              />
              <ListRow
                icon="school-outline"
                title="Einführung erneut ansehen"
                onPress={() => leave(() => router.push(route('/(auth)/onboarding')))}
              />
              <AppUpdateRow />
            </ListGroup>

            {/* Plain text, not a card row: logging out is rare, it already sits
                in the profile menu, and as a red row it was the loudest thing on
                a surface that is mostly for reading. */}
            <Pressable
              onPress={() => leave(() => void logout())}
              disabled={isLoggingOut}
              style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={[styles.logoutText, { color: theme.textSecondary }]}>
                {isLoggingOut ? 'Wird abgemeldet…' : 'Abmelden'}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.medium,
  },
  headerButton: {
    width: 32,
    alignItems: 'flex-start',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 22,
  },
  content: {
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.large,
    gap: spacing.large,
  },
  note: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    lineHeight: 18,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.small,
  },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    // The mesh swatch fills its ring with an absolutely positioned gradient,
    // which would otherwise square off the corners.
    overflow: 'hidden',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.medium,
  },
  option: {
    width: '30%',
    alignItems: 'center',
    gap: spacing.xsmall,
  },
  optionPlate: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: borderRadius.large,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionImage: {
    width: '78%',
    height: '78%',
  },
  optionName: {
    fontSize: 12,
    fontFamily: BODY_FONT,
    fontWeight: '500',
  },
  logout: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xsmall,
  },
  logoutText: {
    fontFamily: BODY_FONT,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.6,
  },
});
