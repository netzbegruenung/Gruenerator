import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReduceTransparency } from '../../../hooks/useAccessibilityPreferences';
import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, colors } from '../../../theme';
import { DetailState } from '../../agentura/detail/DetailParts';

/**
 * The chrome of the site screens, as the redesign draws it for each system: on iOS floating
 * Liquid Glass buttons, a pull-down menu under „⋯“ and a confirmation popover in its place; on
 * Android plain bar buttons, a menu of stacked cards and a centred dialog. One component per
 * element with a `Platform.OS` branch, so the screens stay one tree.
 */
export const IS_IOS = Platform.OS === 'ios';

/** Red of a destructive action, readable on the light and the dark surface. */
export function useDangerColor(): string {
  return useColorScheme() === 'dark' ? colors.error[400] : colors.error[700];
}

/** A floating surface: Liquid Glass where there is some, blur before iOS 26, a card otherwise. */
export function GlassSurface({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const reduceTransparency = useReduceTransparency();
  if (!IS_IOS || reduceTransparency) {
    return <View style={[style, styles.raised, { backgroundColor: theme.card }]}>{children}</View>;
  }
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView style={style} isInteractive>
        {children}
      </GlassView>
    );
  }
  return (
    <BlurView
      intensity={60}
      tint={dark ? 'dark' : 'light'}
      style={[
        style,
        styles.raised,
        {
          overflow: 'hidden',
          backgroundColor: dark ? 'rgba(30,30,30,0.8)' : 'rgba(255,255,255,0.8)',
        },
      ]}
    >
      {children}
    </BlurView>
  );
}

export function BarIconButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: IoniconsIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Ionicons name={icon} size={24} color={theme.text} />
    </Pressable>
  );
}

/**
 * Buttons of the top bar. On iOS they share one glass capsule (a single one is a glass circle);
 * on Android they stand on the page, or on a white pill where the page behind is busy (`filled`).
 */
export function BarGroup({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  const theme = useTheme();
  if (IS_IOS) return <GlassSurface style={styles.capsule}>{children}</GlassSurface>;
  return (
    <View style={[styles.capsule, filled && { backgroundColor: theme.card }]}>{children}</View>
  );
}

export function BackButton({ onPress, filled = false }: { onPress: () => void; filled?: boolean }) {
  return (
    <BarGroup filled={filled}>
      <BarIconButton
        icon={IS_IOS ? 'chevron-back' : 'arrow-back'}
        label="Zurück"
        onPress={onPress}
      />
    </BarGroup>
  );
}

export const MORE_ICON: IoniconsIconName = IS_IOS ? 'ellipsis-horizontal' : 'ellipsis-vertical';

/** The bar under the status bar: back on the left, a centred label, actions on the right. */
export function TopBar({
  left,
  center,
  right,
}: {
  left: ReactNode;
  center?: ReactNode;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
      {left}
      {center !== undefined && IS_IOS ? (
        <View style={[styles.topCenter, { top: insets.top + 4 }]} pointerEvents="none">
          {center}
        </View>
      ) : null}
      {center !== undefined && !IS_IOS ? <View style={styles.topStart}>{center}</View> : null}
      <View style={styles.flex} />
      {right}
    </View>
  );
}

/** Loading, error or not found, with a way back: the screens draw their own header. */
export function StateScreen(props: Parameters<typeof DetailState>[0]) {
  const router = useRouter();
  const theme = useTheme();
  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <TopBar left={<BackButton onPress={() => router.back()} />} />
      <DetailState {...props} />
    </View>
  );
}

/** A full-width action of a sheet or the article: green, or green outline. */
export function ActionButton({
  icon,
  label,
  onPress,
  variant = 'brand',
  disabled = false,
  loading = false,
  style,
}: {
  icon: IoniconsIconName;
  label: string;
  onPress: () => void;
  variant?: 'brand' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const brand = variant === 'brand';
  const fg = brand ? colors.white : theme.textGreen;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy: loading }}
      style={({ pressed }) => [
        styles.action,
        brand
          ? { backgroundColor: colors.primary[600] }
          : { borderColor: theme.textGreen, borderWidth: 1.5 },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Ionicons name={icon} size={20} color={fg} />
      )}
      <Text style={[styles.actionLabel, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export interface MenuItem {
  key: string;
  label: string;
  icon: IoniconsIconName;
  onPress: () => void;
  destructive?: boolean;
}

/**
 * „⋯“ opened: groups of rows under the button. iOS draws one glass card with dividers, Android
 * one card per group, stacked, the outer corners round and the inner ones tight.
 */
export function ActionMenu({
  visible,
  groups,
  onClose,
}: {
  visible: boolean;
  groups: readonly (readonly MenuItem[])[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const danger = useDangerColor();
  const insets = useSafeAreaInsets();
  const shown = groups.filter((g) => g.length > 0);
  const row = (item: MenuItem) => (
    <Pressable
      key={item.key}
      accessibilityRole="menuitem"
      onPress={() => {
        onClose();
        item.onPress();
      }}
      style={({ pressed }) => [
        styles.menuRow,
        pressed && { backgroundColor: theme.buttonBackground },
      ]}
    >
      <Ionicons name={item.icon} size={22} color={item.destructive ? danger : theme.text} />
      <Text style={[styles.menuLabel, { color: item.destructive ? danger : theme.text }]}>
        {item.label}
      </Text>
    </Pressable>
  );
  const top = insets.top + (IS_IOS ? 4 : 56);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Menü schließen"
      />
      {IS_IOS ? (
        <GlassSurface style={[styles.menu, styles.menuIos, { top }]}>
          <View accessibilityRole="menu">
            {shown.map((group, gi) => (
              <View key={gi}>
                {gi > 0 ? (
                  <View style={[styles.divider, { backgroundColor: theme.border }]} />
                ) : null}
                {group.map(row)}
              </View>
            ))}
          </View>
        </GlassSurface>
      ) : (
        <View style={[styles.menu, styles.menuAndroid, { top }]} accessibilityRole="menu">
          {shown.map((group, gi) => {
            const first = gi === 0;
            const last = gi === shown.length - 1;
            return (
              <View
                key={gi}
                style={[
                  styles.menuCard,
                  styles.raised,
                  {
                    backgroundColor: theme.card,
                    borderTopLeftRadius: first ? 20 : 8,
                    borderTopRightRadius: first ? 20 : 8,
                    borderBottomLeftRadius: last ? 20 : 8,
                    borderBottomRightRadius: last ? 20 : 8,
                  },
                ]}
              >
                {group.map(row)}
              </View>
            );
          })}
        </View>
      )}
    </Modal>
  );
}

/**
 * A question before something that cannot simply be taken back. iOS shows it where „⋯“ was
 * tapped, one red button, tapping outside cancels; Android a dialog with „Abbrechen“.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  actionLabel,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  actionLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const danger = useDangerColor();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <Pressable
        style={[StyleSheet.absoluteFill, !IS_IOS && styles.scrim]}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel="Abbrechen"
      />
      {IS_IOS ? (
        <GlassSurface style={[styles.popover, { top: insets.top + 4 }]}>
          <View accessibilityRole="alert" style={styles.popoverText}>
            <Text style={[styles.confirmTitle, { color: theme.text }]}>{title}</Text>
            <Text style={[styles.confirmMessage, { color: theme.textSecondary }]}>{message}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onConfirm}
            style={({ pressed }) => [
              styles.popoverButton,
              { backgroundColor: theme.buttonBackground },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.popoverButtonLabel, { color: danger }]}>{actionLabel}</Text>
          </Pressable>
        </GlassSurface>
      ) : (
        <View style={styles.dialogWrap} pointerEvents="box-none">
          <View accessibilityRole="alert" style={[styles.dialog, { backgroundColor: theme.card }]}>
            <Text style={[styles.dialogTitle, { color: theme.text }]}>{title}</Text>
            <Text style={[styles.confirmMessage, { color: theme.textSecondary }]}>{message}</Text>
            <View style={styles.dialogButtons}>
              <Pressable accessibilityRole="button" onPress={onCancel} style={styles.dialogButton}>
                <Text style={[styles.dialogButtonLabel, { color: theme.textGreen }]}>
                  Abbrechen
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onConfirm} style={styles.dialogButton}>
                <Text style={[styles.dialogButtonLabel, { color: danger }]}>{actionLabel}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
}

/** A row of a sheet: icon, title with an optional second line, chevron. */
export function SheetRow({
  icon,
  title,
  subtitle,
  onPress,
  trailing,
  last = false,
}: {
  icon: IoniconsIconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  trailing?: ReactNode;
  last?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      style={({ pressed }) => [
        styles.sheetRow,
        !last && { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={22} color={theme.textGreen} />
      <View style={styles.flex}>
        <Text style={[styles.sheetRowTitle, { color: theme.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sheetRowSubtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {trailing ??
        (onPress ? (
          <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
        ) : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  raised: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
  capsule: {
    flexDirection: 'row',
    borderRadius: 999,
    paddingHorizontal: IS_IOS ? 0 : 0,
    overflow: IS_IOS ? 'visible' : 'hidden',
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  topCenter: { position: 'absolute', left: 110, right: 110, height: 44, justifyContent: 'center' },
  topStart: { paddingLeft: 4, flexShrink: 1 },
  action: {
    height: 52,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  actionLabel: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  menu: { position: 'absolute', right: 12, width: 248 },
  menuIos: { borderRadius: 28, paddingVertical: 8, overflow: 'hidden' },
  menuAndroid: { gap: 4 },
  menuCard: { paddingVertical: 4, overflow: 'hidden' },
  menuRow: {
    height: 52,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  menuLabel: { fontFamily: BODY_FONT, fontSize: 17 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 20, marginVertical: 6 },
  scrim: { backgroundColor: 'rgba(11,15,13,0.45)' },
  popover: {
    position: 'absolute',
    right: 12,
    width: 290,
    borderRadius: 34,
    paddingTop: 22,
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 6,
    overflow: 'hidden',
  },
  popoverText: { paddingHorizontal: 6, paddingBottom: 10, gap: 6 },
  confirmTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18, lineHeight: 24 },
  confirmMessage: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 23 },
  popoverButton: { height: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  popoverButtonLabel: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  dialogWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 32 },
  dialog: { borderRadius: 28, paddingTop: 24, paddingHorizontal: 24, paddingBottom: 16, gap: 12 },
  dialogTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 22, lineHeight: 28 },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4 },
  dialogButton: { height: 48, paddingHorizontal: 12, justifyContent: 'center' },
  dialogButtonLabel: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
  sheetRow: {
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sheetRowTitle: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 24 },
  sheetRowSubtitle: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 20 },
});
