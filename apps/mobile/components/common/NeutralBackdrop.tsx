import { useColorScheme } from 'react-native';

import { colors } from '../../theme';

/** Light-mode page colours; dark mode is always the same near-black. */
const TONES = {
  // Halfway between primary[50] and white: primary[50] read too green as a page.
  green: '#F7FBF9',
  /**
   * Projekte, Termine, Agents and the settings: the ground of /friends on the web
   * (`--dash-page`). Too close to white to set a card off: cards need a shadow.
   */
  eucalyptus: '#FAFCFB',
  grey: colors.grey[50],
  white: colors.white,
} as const;

/**
 * The same colour as a value, for `ScreenScaffold`'s `pageColor`. Tab screens
 * that scroll take this instead of the backdrop view (see `ScreenScaffold`).
 */
export function useNeutralPageColor(tone: keyof typeof TONES = 'eucalyptus'): string {
  const dark = useColorScheme() === 'dark';
  return dark ? colors.grey[950] : TONES[tone];
}
