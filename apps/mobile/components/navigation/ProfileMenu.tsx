import { useAuth } from '@gruenerator/shared/hooks';
import { toolIconKey } from '@gruenerator/shared/icons';
import { DOKU_URL, NEWSLETTER_SIGNUP_URL } from '@gruenerator/shared/links';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Modal,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawerStore } from '../../hooks/useDrawerStore';
import { useUnreadCount } from '../../hooks/useNotifications';
import { logout } from '../../services/auth';
import { lightTheme, darkTheme, colors, spacing, borderRadius, BODY_FONT } from '../../theme';
import { ProfileAvatar } from '../common';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { NotificationList } from '../notifications/NotificationList';
import { openSettings } from '../settings/openSettings';

/** Public pages, opened in the in-app browser. */
const LINKS = [
  { id: 'doku', label: 'Doku', url: DOKU_URL },
  { id: 'newsletter', label: 'Newsletter', url: NEWSLETTER_SIGNUP_URL },
] as const;

const getPossessiveForm = (name: string | undefined): string => {
  if (!name) return 'Dein';
  if (/[sßzx]$/.test(name) || name.endsWith('ss') || name.endsWith('tz') || name.endsWith('ce')) {
    return `${name}'`;
  }
  return `${name}'s`;
};

interface Anchor {
  /** Where the trigger begins; the panel ends above it. */
  top: number;
  right: number;
  width: number;
}

const PANEL_WIDTH = 280;

/** The badge sits on a 32 pt avatar; past this scale it would cover it. Its pill grows
 *  with the text (`minHeight`): at a fixed 16 pt, „9+" was cut off from 200 % on (#6271). */
export const BADGE_MAX_FONT_SCALE = 1.5;

/**
 * The account, at the foot of the drawer: a tap on the face opens the menu above
 * it. Whatever leads to another page closes the drawer on the way.
 */
export function ProfileMenu() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const closeDrawer = useDrawerStore((s) => s.closeDrawer);
  const { user, isLoggingOut } = useAuth();
  const unreadCount = useUnreadCount();

  const triggerRef = useRef<ViewInstance>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor>({ top: 0, right: 0, width: PANEL_WIDTH });

  const handleOpen = useCallback(() => {
    triggerRef.current?.measureInWindow((x, y, triggerWidth) => {
      const end = x + triggerWidth;
      setAnchor({
        top: y,
        right: screenWidth - end,
        width: Math.min(PANEL_WIDTH, end - spacing.medium),
      });
      setOpen(true);
    });
  }, [screenWidth]);

  const handleLogout = useCallback(() => {
    setOpen(false);
    void logout();
  }, []);

  const handleNavigate = useCallback(() => {
    setOpen(false);
    closeDrawer();
  }, [closeDrawer]);

  // The menu stays until the browser is done: iOS presents it above the menu, and
  // would drop it if the menu were on its way out at that moment.
  const handleLink = useCallback((url: string) => {
    void WebBrowser.openBrowserAsync(url).finally(() => setOpen(false));
  }, []);

  const firstName = user?.display_name?.split(' ')[0];

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={handleOpen}
        style={styles.trigger}
        hitSlop={8}
        // The badge sits inside the button, and on iOS an accessible element hides its
        // children: without the count here, VoiceOver never heard it (#6271).
        accessibilityLabel={
          unreadCount > 0
            ? `Profilmenü öffnen, ${unreadCount} ungelesene Benachrichtigungen`
            : 'Profilmenü öffnen'
        }
        accessibilityRole="button"
      >
        <ProfileAvatar
          userId={user?.id}
          displayName={user?.display_name}
          email={user?.email}
          size="small"
        />
        {unreadCount > 0 && (
          <View style={styles.triggerBadge}>
            <Text maxFontSizeMultiplier={BADGE_MAX_FONT_SCALE} style={styles.triggerBadgeText}>
              {unreadCount > 9 ? '9+' : unreadCount}
            </Text>
          </View>
        )}
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        {/* Backdrop and panel are siblings: on iOS an accessible element hides everything
            inside it, so a panel nested in the backdrop button was out of VoiceOver's
            reach — the tree held only „Profilmenü schließen" (#6271). */}
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Profilmenü schließen"
          />
          <View
            pointerEvents="box-none"
            style={[
              styles.slot,
              {
                top: insets.top,
                right: anchor.right,
                width: anchor.width,
                height: anchor.top - spacing.xsmall - insets.top,
              },
            ]}
          >
            <View
              style={[
                styles.panel,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  openSettings();
                  handleNavigate();
                }}
                style={({ pressed }) => [
                  styles.header,
                  { backgroundColor: pressed ? theme.surface : 'transparent' },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Profil und Einstellungen öffnen"
              >
                <ProfileAvatar
                  userId={user?.id}
                  displayName={user?.display_name}
                  email={user?.email}
                  size="medium"
                />
                <View style={styles.headerInfo}>
                  <Text style={[styles.headerName, { color: theme.text }]} numberOfLines={1}>
                    {getPossessiveForm(firstName)} Grünerator
                  </Text>
                  <Text
                    style={[styles.headerEmail, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {user?.email || ''}
                  </Text>
                </View>
              </Pressable>

              <View style={[styles.separator, { backgroundColor: theme.border }]} />

              <Pressable
                onPress={() => {
                  openSettings();
                  handleNavigate();
                }}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: pressed ? theme.surface : 'transparent' },
                ]}
                accessibilityRole="button"
              >
                <Ionicons name="settings-outline" size={20} color={theme.textSecondary} />
                <Text style={[styles.rowLabel, { color: theme.text }]}>Einstellungen</Text>
              </Pressable>

              {/* Brings its own leading separator, and renders nothing at all when
                there are no notifications — so an empty feed costs no space. */}
              <NotificationList onNavigate={handleNavigate} />

              <View style={[styles.separator, { backgroundColor: theme.border }]} />

              {LINKS.map(({ id, label, url }) => (
                <Pressable
                  key={id}
                  onPress={() => handleLink(url)}
                  style={({ pressed }) => [
                    styles.row,
                    { backgroundColor: pressed ? theme.surface : 'transparent' },
                  ]}
                  accessibilityRole="link"
                  accessibilityLabel={label}
                  accessibilityHint="Öffnet im Browser"
                >
                  <MenuIcon name={toolIconKey(id)} size={20} color={theme.textSecondary} />
                  <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
                  <Ionicons name="open-outline" size={16} color={theme.textSecondary} />
                </Pressable>
              ))}

              <View style={[styles.separator, { backgroundColor: theme.border }]} />

              <Pressable
                onPress={handleLogout}
                disabled={isLoggingOut}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: pressed ? theme.surface : 'transparent',
                    opacity: isLoggingOut ? 0.5 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: isLoggingOut, busy: isLoggingOut }}
              >
                <Ionicons name="log-out-outline" size={20} color={colors.error[600]} />
                <Text style={[styles.rowLabel, { color: colors.error[600] }]}>
                  {isLoggingOut ? 'Wird abgemeldet…' : 'Abmelden'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    position: 'relative',
    padding: spacing.xxsmall,
  },
  triggerBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: colors.error[500],
    borderRadius: 9,
    minWidth: 16,
    minHeight: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  triggerBadgeText: {
    color: 'white',
    fontFamily: BODY_FONT,
    fontSize: 9,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
  },
  // From the top of the screen to just above the face; the panel sits at its foot.
  slot: { position: 'absolute', justifyContent: 'flex-end' },
  panel: {
    flexShrink: 1,
    borderRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    borderCurve: 'continuous',
    paddingVertical: spacing.xsmall,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
  },
  headerInfo: {
    flex: 1,
    gap: 1,
  },
  headerName: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '700',
  },
  headerEmail: {
    fontFamily: BODY_FONT,
    fontSize: 12,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.medium,
    marginVertical: spacing.xxsmall,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.medium,
    borderCurve: 'continuous',
    marginHorizontal: spacing.xsmall,
  },
  rowLabel: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '500',
  },
});
