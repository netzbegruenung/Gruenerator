import { StyleSheet, Text } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';

/** Der graue Hinweistext unter einer Gruppe im Einstellungs-Sheet. */
export function SettingsNote({ children }: { children: string | null }) {
  const theme = useTheme();
  if (!children) return null;
  return <Text style={[styles.note, { color: theme.textSecondary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  note: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    lineHeight: 18,
  },
});
