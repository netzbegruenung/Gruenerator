import { type ChatBackground } from '@gruenerator/contracts';
import { getRobotAvatarUrl } from '@gruenerator/shared/avatar';
import { useAuth } from '@gruenerator/shared/hooks';
import { chatBackgroundsFor, getSettingsEntry } from '@gruenerator/shared/settings';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { Alert, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { MeshGradient } from '../../components/common/MeshGradient';
import { THEME_LABELS } from '../../components/settings/settingsLabels';
import { SettingsScreen, SettingsSection } from '../../components/settings/SettingsScreen';
import { useChatBackground } from '../../hooks/useChatBackground';
import { useTheme } from '../../hooks/useTheme';
import { setChatBackground } from '../../services/chatBackground';
import { usePreferencesStore, type ThemeMode } from '../../stores/preferencesStore';
import { colors, BODY_FONT, HEADING_FONT_SEMIBOLD } from '../../theme';
import { chatBackgroundColor, chatBackgroundMesh, darkMesh } from '../../theme/chatBackgrounds';

const IOS = Platform.OS === 'ios';

const MODES: readonly { value: ThemeMode; icon: IoniconsIconName }[] = [
  { value: 'light', icon: 'sunny-outline' },
  { value: 'dark', icon: 'moon-outline' },
  { value: 'system', icon: 'contrast-outline' },
];

/**
 * Aussehen und Hintergrund der Startseite auf einer Seite, mit einer Vorschau
 * der Startseite darüber: beides zusammen entscheidet, wie sie aussieht.
 */
export default function DarstellungScreen() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const { user } = useAuth();
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const current = useChatBackground();

  const fill = (key: ChatBackground, id: string) => {
    // The tiles preview the screen, so they follow the colour scheme too — a
    // light mesh in a dark picker would promise the wrong thing.
    const light = chatBackgroundMesh(key);
    const mesh = light && dark ? darkMesh(light) : light;
    return {
      color: chatBackgroundColor(key) ?? (dark ? colors.grey[950] : colors.white),
      mesh: mesh ? <MeshGradient mesh={mesh} id={id} /> : null,
    };
  };
  const preview = fill(current.key, 'preview');
  const firstName = user?.display_name?.split(' ')[0] ?? '';
  const trackColor = dark ? colors.grey[900] : colors.secondary[100];

  return (
    <SettingsScreen title="Darstellung">
      <View
        style={[styles.preview, { backgroundColor: preview.color }]}
        accessibilityRole="image"
        accessibilityLabel="Vorschau der Startseite"
      >
        {preview.mesh}
        <View style={styles.previewTop}>
          <Ionicons name="menu" size={18} color={theme.text} />
          {user?.avatar_robot_id ? (
            <Image
              source={{ uri: getRobotAvatarUrl(Number(user.avatar_robot_id)) }}
              style={styles.previewAvatar}
              contentFit="cover"
            />
          ) : null}
        </View>
        <Text style={[styles.previewGreeting, { color: theme.text }]} numberOfLines={2}>
          {firstName ? `Hallo ${firstName}` : 'Hallo'}
        </Text>
        <View style={[styles.previewComposer, { backgroundColor: theme.card }]}>
          <View
            style={[
              styles.previewLine,
              { backgroundColor: dark ? colors.grey[500] : colors.grey[200] },
            ]}
          />
        </View>
      </View>

      <SettingsSection title={getSettingsEntry('allgemein.aussehen').title} bare>
        <View
          style={[styles.segments, IOS && { backgroundColor: trackColor }]}
          accessibilityRole="radiogroup"
          accessibilityLabel={getSettingsEntry('allgemein.aussehen').title}
        >
          {MODES.map((mode, i) => {
            const selected = themeMode === mode.value;
            const shape = IOS
              ? styles.segmentIos
              : {
                  borderTopLeftRadius: i === 0 ? 24 : 4,
                  borderBottomLeftRadius: i === 0 ? 24 : 4,
                  borderTopRightRadius: i === MODES.length - 1 ? 24 : 4,
                  borderBottomRightRadius: i === MODES.length - 1 ? 24 : 4,
                };
            const background = selected
              ? IOS
                ? theme.card
                : colors.primary[600]
              : IOS
                ? 'transparent'
                : theme.card;
            const foreground = selected && !IOS ? colors.white : theme.text;
            return (
              <Pressable
                key={mode.value}
                onPress={() => void setThemeMode(mode.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[
                  styles.segment,
                  shape,
                  { backgroundColor: background },
                  IOS && selected && styles.segmentShadow,
                ]}
              >
                <Ionicons name={mode.icon} size={18} color={foreground} />
                <Text style={[styles.segmentText, { color: foreground }]} numberOfLines={1}>
                  {THEME_LABELS[mode.value]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SettingsSection>

      <SettingsSection
        title="Hintergrund der Startseite"
        note={getSettingsEntry('hintergrund.startseite').description}
        bare
      >
        <View style={styles.tiles}>
          {chatBackgroundsFor('mobile').map((preset) => {
            const selected = preset.key === current.key;
            const tile = fill(preset.key as ChatBackground, `tile-${preset.key}`);
            return (
              <Pressable
                key={preset.key}
                onPress={() => {
                  void setChatBackground(preset.key as ChatBackground).catch(() => {
                    Alert.alert('Fehler', 'Hintergrund konnte nicht gespeichert werden.');
                  });
                }}
                accessibilityRole="radio"
                accessibilityLabel={preset.label}
                accessibilityHint={preset.description}
                accessibilityState={{ selected }}
                style={styles.tileCell}
              >
                <View
                  style={[
                    styles.tileRing,
                    { borderColor: selected ? theme.textGreen : 'transparent' },
                  ]}
                >
                  <View
                    style={[
                      styles.tile,
                      {
                        backgroundColor: tile.color,
                        borderColor: dark ? colors.grey[700] : colors.grey[200],
                      },
                    ]}
                  >
                    {tile.mesh}
                  </View>
                </View>
                <Text
                  style={[
                    styles.tileLabel,
                    { color: theme.text },
                    selected && styles.tileLabelSelected,
                  ]}
                  numberOfLines={1}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SettingsSection>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    width: 188,
    height: 292,
    borderRadius: 30,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingVertical: 18,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewAvatar: { width: 24, height: 24, borderRadius: 12 },
  previewGreeting: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 19,
    lineHeight: 24,
    textAlign: 'center',
  },
  previewComposer: {
    height: 56,
    borderRadius: 18,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  previewLine: { width: 84, height: 7, borderRadius: 4 },
  segments: {
    flexDirection: 'row',
    gap: IOS ? 0 : 2,
    padding: IOS ? 3 : 0,
    borderRadius: 23,
  },
  segment: {
    flex: 1,
    minHeight: IOS ? 44 : 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 8,
  },
  segmentIos: { borderRadius: 20 },
  segmentShadow: {
    shadowColor: colors.black,
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { fontFamily: BODY_FONT, fontSize: 16 },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
    columnGap: 14,
    padding: 4,
  },
  tileCell: {
    width: '30%',
    flexGrow: 1,
    maxWidth: '31.5%',
    alignItems: 'center',
    gap: 10,
  },
  tileRing: {
    width: '100%',
    padding: 2,
    borderRadius: 24,
    borderWidth: 3,
  },
  tile: {
    height: 96,
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  tileLabel: { fontFamily: BODY_FONT, fontSize: 14 },
  tileLabelSelected: { fontWeight: '700' },
});
