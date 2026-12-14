import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type ReactElement } from 'react';
import { Pressable, StyleSheet, TextInput, useColorScheme, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';

/** Web's `WorkplaceSearchHero` pill: border, text and button greens taken from there. */
const PILL_BORDER_LIGHT = '#DFE8E2';
const PILL_TEXT_LIGHT = '#22382E';
const BUTTON_GREEN = '#4C8A6E';

/** The one search field of the Workplace, shaped like web's pill. */
export function WorkplaceSearchPill({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}): ReactElement {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <View
      accessibilityRole="search"
      style={[
        styles.pill,
        {
          backgroundColor: theme.card,
          borderColor: dark ? theme.cardBorder : PILL_BORDER_LIGHT,
        },
      ]}
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="Workplace durchsuchen …"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Workplace durchsuchen"
        style={[styles.input, { color: dark ? theme.text : PILL_TEXT_LIGHT }]}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 ? (
        // Its own button on both platforms: `clearButtonMode` exists on iOS only.
        <Pressable
          onPress={() => onChange('')}
          accessibilityRole="button"
          accessibilityLabel="Suche zurücksetzen"
          style={styles.clear}
        >
          <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
        </Pressable>
      ) : null}
      <View
        style={styles.button}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Ionicons name="search" size={17} color="#fff" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingRight: 6,
    paddingLeft: 18,
    boxShadow: '0 4px 22px rgba(31, 63, 51, 0.07)',
  },
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BUTTON_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
