import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';

import { type CalendarGroup } from './calendarChoice';

/** A tick per calendar; a tick applies at once and the sheet stays. */
export function CalendarPickerSheet({
  visible,
  onClose,
  groups,
  onToggle,
}: {
  visible: boolean;
  onClose: () => void;
  groups: CalendarGroup[];
  onToggle: (id: string, isShown: boolean, isOptIn: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} padded>
      <ScrollView style={styles.scroll} alwaysBounceVertical={false}>
        {groups.map(({ label, calendars, note }) => (
          <View key={label}>
            <Text accessibilityRole="header" style={[styles.group, { color: theme.text }]}>
              {label}
            </Text>
            {calendars.map(({ id, name, color, isShown, isOptIn, status }) => (
              <Pressable
                key={id}
                onPress={() => onToggle(id, !isShown, isOptIn)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isShown }}
                accessibilityLabel={status ? `${name}, ${status}` : name}
                style={styles.row}
              >
                <View
                  style={[
                    styles.box,
                    { borderColor: color, backgroundColor: isShown ? color : undefined },
                  ]}
                >
                  {isShown && <Ionicons name="checkmark" size={16} color={colors.white} />}
                </View>
                <View style={styles.text}>
                  <Text style={[typography.body, { color: theme.text }]}>{name}</Text>
                  {status && (
                    <Text style={[typography.bodySmall, { color: theme.textSecondary }]}>
                      {status}
                    </Text>
                  )}
                </View>
              </Pressable>
            ))}
            {note && (
              <Text style={[typography.bodySmall, { color: theme.textSecondary }]}>{note}</Text>
            )}
          </View>
        ))}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // Shrinks inside the sheet's height, so a long list scrolls.
  scroll: { flexShrink: 1, marginBottom: spacing.medium },
  group: { ...typography.bodyBold, paddingTop: spacing.medium },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    minHeight: 48,
    paddingVertical: spacing.xsmall,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
