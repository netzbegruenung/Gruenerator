import { StyleSheet, Text } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';

/** Beside a title: what it names is new and may still change. */
export function TestPhaseBadge() {
  const theme = useTheme();
  return (
    <Text style={[styles.badge, { color: theme.text, borderColor: theme.border }]}>Testphase</Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
