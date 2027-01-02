import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
} from 'react-native';

import { colors, spacing, HEADING_FONT_SEMIBOLD } from '../../theme';

import type { Ref } from 'react';
import type { StyleProp, ViewInstance, ViewStyle } from 'react-native';

/**
 * Shared floating action button at the bottom right. Android (Material 3): a
 * rounded square in a middle eucalyptus with a dark icon, lighter than the
 * actions it starts yet clear of the white cards and the tab bar's pill. iOS:
 * a strong round one. Consolidates the `fab` style that was
 * copy-pasted per screen. Pass `style` to nudge position (e.g. raise above a
 * composer) or override the background. Pass `loading` to show a spinner in
 * place of the icon while an action runs (e.g. docs "create document").
 */
export function Fab({
  icon,
  onPress,
  accessibilityLabel,
  color: ownColor,
  loading = false,
  disabled = false,
  style,
  label,
  ref,
}: {
  ref?: Ref<ViewInstance>;
  icon: IoniconsIconName;
  /** Makes it an extended FAB: icon and text, for an action that must not be missed. */
  label?: string;
  onPress: () => void;
  accessibilityLabel?: string;
  color?: string;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isDark = useColorScheme() === 'dark';
  const isMaterial = Platform.OS === 'android';
  const ground = !isMaterial
    ? colors.secondary[600]
    : isDark
      ? colors.secondary[700]
      : colors.secondary[200];
  const color =
    ownColor ??
    (!isMaterial ? colors.white : isDark ? colors.secondary[50] : colors.secondary[900]);
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.fab,
        label ? styles.extended : null,
        { backgroundColor: ground, opacity: pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <Ionicons name={icon} size={22} color={color} />
      )}
      {label ? <Text style={[styles.label, { color }]}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: spacing.medium,
    bottom: spacing.medium,
    width: 56,
    height: 56,
    borderRadius: Platform.OS === 'android' ? 16 : 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.27,
    shadowRadius: 4.65,
  },
  extended: {
    width: 'auto',
    flexDirection: 'row',
    gap: spacing.xsmall,
    paddingLeft: spacing.medium,
    paddingRight: spacing.large,
  },
  label: { fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 16 },
});
