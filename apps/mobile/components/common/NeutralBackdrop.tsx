import { StyleSheet, View, useColorScheme } from 'react-native';

import { colors } from '../../theme';

/** Light-mode page colours; dark mode is always the same near-black. */
const TONES = {
  vanilla: colors.neutral[500],
  // Halfway between primary[50] and white: primary[50] read too green as a page.
  green: '#F7FBF9',
  grey: colors.grey[50],
  white: colors.white,
} as const;

/**
 * A plain page instead of the app's green-tinted gradient — for screens whose own
 * accent (Projekte blue, Grüneratoren cards) carries the colour. Soft vanilla by
 * default; the Workplace takes a very soft green, Tools light grey under white
 * tiles. Pass it as
 * `ScreenScaffold`'s `backdrop`.
 */
export function NeutralBackdrop({ tone = 'vanilla' }: { tone?: keyof typeof TONES }) {
  const backgroundColor = useNeutralPageColor(tone);
  return <View pointerEvents="none" style={[styles.fill, { backgroundColor }]} />;
}

/**
 * The same colour as a value, for `ScreenScaffold`'s `pageColor`. Tab screens
 * that scroll take this instead of the backdrop view (see `ScreenScaffold`).
 */
export function useNeutralPageColor(tone: keyof typeof TONES = 'vanilla'): string {
  const dark = useColorScheme() === 'dark';
  return dark ? colors.grey[950] : TONES[tone];
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
