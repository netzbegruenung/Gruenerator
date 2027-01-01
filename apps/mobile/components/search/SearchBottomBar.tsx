import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, borderRadius, spacing } from '../../theme';

/**
 * The search field at the foot of the app search, over the keyboard: back
 * arrow, input, clear button. Where the thumb is, as in ChatGPT's app.
 */
export function SearchBottomBar({
  value,
  onChange,
  onBack,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onBack: () => void;
  placeholder: string;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.pill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Pressable
        onPress={onBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Zurück"
      >
        <Ionicons name="arrow-back" size={24} color={theme.text} />
      </Pressable>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text }]}
        returnKeyType="search"
        autoFocus
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChange('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Suche zurücksetzen"
        >
          <Ionicons name="close-circle" size={24} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    height: 56,
    paddingHorizontal: spacing.medium,
    borderRadius: borderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontFamily: BODY_FONT, fontSize: 17, paddingVertical: 0 },
});
