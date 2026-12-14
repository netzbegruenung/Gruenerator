import { StyleSheet, View, useColorScheme } from 'react-native';

import { colors } from '../../theme';

/**
 * A plain soft vanilla page instead of the app's green-tinted gradient — for
 * screens whose own accent (Projekte blue, Grüneratoren cards) carries the
 * colour. The white cards stand off it without a grey. Pass it as
 * `ScreenScaffold`'s `backdrop`.
 */
export function NeutralBackdrop() {
  const dark = useColorScheme() === 'dark';
  return (
    <View
      pointerEvents="none"
      style={[styles.fill, { backgroundColor: dark ? colors.grey[950] : colors.neutral[500] }]}
    />
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
