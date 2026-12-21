import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { View, Text, Pressable, StyleSheet, useColorScheme } from 'react-native';

import { colors, spacing, borderRadius, lightTheme, darkTheme, BODY_FONT } from '../../theme';

export interface ChipOption {
  id: string;
  label: string;
  shortLabel?: string;
}

interface ChipGroupProps<T extends string> {
  options: readonly ChipOption[];
  selected: T | T[];
  onSelect: (value: T | T[]) => void;
  multiSelect?: boolean;
  icons?: Record<string, IoniconsIconName>;
  /** Fill of a selected chip; the app green by default. White sits on it. */
  accentColor?: string;
}

export function ChipGroup<T extends string>({
  options,
  selected,
  onSelect,
  multiSelect = false,
  icons,
  accentColor = colors.primary[600],
}: ChipGroupProps<T>) {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;

  const isSelected = (id: string): boolean => {
    if (multiSelect) {
      return Array.isArray(selected) && selected.includes(id as T);
    }
    return selected === id;
  };

  const handlePress = (id: T) => {
    if (multiSelect) {
      const currentSelected = Array.isArray(selected) ? selected : [];
      if (currentSelected.includes(id)) {
        onSelect(currentSelected.filter((s) => s !== id) as T[]);
      } else {
        onSelect([...currentSelected, id] as T[]);
      }
    } else {
      onSelect(id);
    }
  };

  return (
    <View style={styles.container}>
      {options.map((option) => {
        const active = isSelected(option.id);
        const icon = icons?.[option.id];
        return (
          <Pressable
            key={option.id}
            onPress={() => handlePress(option.id as T)}
            style={styles.target}
            accessibilityRole={multiSelect ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: active }}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.chip,
                  {
                    borderColor: active ? accentColor : theme.border,
                    backgroundColor: active ? accentColor : 'transparent',
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                {icon && <Ionicons name={icon} size={16} color={active ? '#fff' : theme.text} />}
                <Text style={[styles.chipText, { color: active ? '#fff' : theme.text }]}>
                  {option.label}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

// Material 3 filter chips: the pill is drawn 36 high, but the pressable around
// it is 48 (Android's minimum touch target; iOS asks for 44). hitSlop would not
// do: Android drops touches outside a horizontal ScrollView as tall as the chip.
// The target's own 6 above and below already part wrapped rows, so rows need
// no gap of their own; chips stay 8 apart side by side.
const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.xsmall,
  },
  target: {
    minHeight: 48,
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: BODY_FONT,
    fontSize: 14,
    fontWeight: '500',
  },
});
