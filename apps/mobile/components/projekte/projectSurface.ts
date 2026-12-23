import { useColorScheme } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { colors } from '../../theme';

/**
 * Die Farben der Projektseite: weiße Seite, Karten mit weichem Schatten wie im Web,
 * Bedienelemente in Tannengrün (weiße Schrift darauf erreicht 4,5:1).
 */
export function useProjectSurface() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return {
    page: theme.background,
    text: theme.text,
    muted: theme.textSecondary,
    icon: theme.textGreen,
    /** Karten der Übersicht. */
    card: theme.card,
    /** Listen im Inhalt. */
    list: dark ? theme.card : '#F6F9F7',
    line: dark ? 'rgba(255,255,255,0.14)' : 'rgba(60,60,60,0.12)',
    /** Kachel im Workplace; `plateStrong` für Symbole und Auswahl auf einer Liste. */
    plate: dark ? colors.secondary[900] : colors.primary[50],
    plateStrong: dark ? colors.primary[800] : colors.primary[100],
    /** Text und Symbol auf `plate` und `plateStrong`. */
    onPlate: dark ? colors.primary[100] : colors.primary[700],
    field: dark ? theme.card : '#F1F4F2',
    veil: dark ? 'rgba(38,38,38,0.72)' : 'rgba(255,255,255,0.72)',
    control: colors.primary[600],
    onControl: colors.white,
  };
}
