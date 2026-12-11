import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type ReactElement } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { darkTheme } from '../../theme/colors';

/** Web's `StudioHero` pill: border and button greens taken from there. */
const PILL_BORDER_LIGHT = '#DFE8E2';
const PILL_TEXT_LIGHT = '#22382E';
const BUTTON_GREEN = '#4C8A6E';

/** The one search field of the Studio, shaped like the web Studio's pill. */
export function StudioSearchPill({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}): ReactElement {
  const theme = useTheme();
  const dark = theme === darkTheme;
  return (
    <View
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
        placeholder="Studio durchsuchen …"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Studio durchsuchen"
        style={[styles.input, { color: dark ? theme.text : PILL_TEXT_LIGHT }]}
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCorrect={false}
      />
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
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingRight: 6,
    paddingLeft: 18,
    shadowColor: '#1F3F33',
    shadowOpacity: 0.07,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 4 },
  },
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8 },
  button: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BUTTON_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
