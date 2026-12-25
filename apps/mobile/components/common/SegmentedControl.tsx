import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { borderRadius, colors, spacing, HEADING_FONT_SEMIBOLD } from '../../theme';

export interface SegmentedOption {
  value: string;
  /** Announced to screen readers. */
  label: string;
  /** Shown in the segment. */
  short: string;
  disabled: boolean;
  /** Shown before the label. */
  icon?: ComponentProps<typeof Ionicons>['name'];
}

interface SegmentedControlProps {
  options: SegmentedOption[];
  /** null: nothing selected. */
  value: string | null;
  onChange: (value: string) => void;
  /** Names the group for screen readers. */
  accessibilityLabel: string;
  /** Fill of the chosen pill; a tool's own accent where it has one. */
  activeColor?: string;
  /**
   * `track`: one grey surface with the chosen side raised, as on web's poll page. For
   * switching between two views, where a filled pill would look like the page's action.
   */
  variant?: 'pills' | 'track';
}

/**
 * One choice out of a few, all visible: web's pill pair — outlined pills of
 * equal width, the chosen one filled Eucalyptus.
 */
export function SegmentedControl({
  options,
  value,
  onChange,
  accessibilityLabel,
  activeColor = colors.secondary[600],
  variant = 'pills',
}: SegmentedControlProps) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const outline = isDark ? colors.grey[700] : colors.grey[200];
  const isTrack = variant === 'track';
  const pillStyle = (selected: boolean, pressed: boolean) =>
    selected
      ? { backgroundColor: activeColor, borderColor: activeColor }
      : { borderColor: outline, backgroundColor: pressed ? theme.surface : 'transparent' };
  const raised = { backgroundColor: isDark ? colors.grey[600] : colors.white };
  return (
    <View
      style={isTrack ? [styles.track, { backgroundColor: theme.buttonBackground }] : styles.row}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const color = selected && !isTrack ? colors.white : theme.text;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            disabled={option.disabled}
            // 40 high to look at, 48 to touch.
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [
              styles.pill,
              isTrack
                ? [styles.segment, selected && [styles.raised, raised], pressed && styles.pressed]
                : pillStyle(selected, pressed),
              option.disabled && styles.disabled,
            ]}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected, disabled: option.disabled }}
          >
            {option.icon ? <Ionicons name={option.icon} size={16} color={color} /> : null}
            <Text
              style={[styles.text, { color }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {option.short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.xsmall },
  track: { flexDirection: 'row', padding: 4, borderRadius: borderRadius.full },
  pill: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 40,
    gap: spacing.xxsmall,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.small,
  },
  segment: { borderColor: 'transparent' },
  raised: { boxShadow: '0 1px 3px rgba(0, 0, 0, 0.15)' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  text: { fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 14, flexShrink: 1 },
});
