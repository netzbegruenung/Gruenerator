import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { borderRadius, chatType, spacing } from '../../theme';

import type { Theme } from '../../theme/colors';

/** One row height for both lists — navigation and conversations. */
export const ROW_HEIGHT = 52;

/** Paired with the row text: a 20dp glyph read undersized beside 17pt. */
export const DRAWER_ICON = 22;

/** An entry of the drawer's menu: a tool, or Soli and Groala. */
export function DrawerNavRow({
  theme,
  icon,
  title,
  accessibilityLabel,
  accessibilityHint,
  disabled,
  onPress,
  onLongPress,
  children,
}: {
  theme: Theme;
  icon: ReactNode;
  title: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Behind the title: a status, a dot. */
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={disabled}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.surface : 'transparent' },
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      {icon}
      <Text style={[styles.label, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.medium,
    marginHorizontal: spacing.xsmall,
    // 8 (list) + 8 (margin) + 4 = 20: the icon sits on the same edge as the text
    // of every row without one.
    paddingHorizontal: spacing.xxsmall,
    minHeight: ROW_HEIGHT,
    borderRadius: borderRadius.medium,
  },
  // chatBody, not chatTitle: in the drawer these rows ARE the content, not the
  // heading of a card sitting inside it. At chatTitle's 15 they read as captions
  // next to a 24pt wordmark in a 52dp row — the reference sits at ~17.
  label: {
    ...chatType.chatBody,
    flexShrink: 1,
    fontWeight: '500',
  },
});
