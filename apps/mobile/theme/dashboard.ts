import { useColorScheme } from 'react-native';

import { colors } from './colors';

/**
 * Farben der Dashboard-Flächen (Briefing, Umfragen und der Schlagzeilen-Slider auf
 * Tools). Bis 12/2026 Magenta wie im Web (`dashboardTokens.css`); die App nimmt
 * seitdem ihr eigenes Grün aus `colors.primary`, die Seite den Vanilleton aller
 * Tabs. Die Namen `mg*` sind geblieben. Komponenten lesen sie nur über
 * {@link useDashboardColors}, nie als Literal.
 */
export interface DashboardColors {
  mg: string;
  mgInk: string;
  onMg: string;
  mgTint: string;
  mgTint2: string;
  mgSub: string;
  mgDot: string;
  page: string;
  card: string;
  skeleton: string;
}

export const dashboardColors = {
  light: {
    mg: colors.primary[600],
    mgInk: colors.primary[600],
    onMg: colors.white,
    mgTint: colors.primary[50],
    mgTint2: colors.primary[100],
    mgSub: colors.primary[700],
    mgDot: colors.primary[200],
    page: colors.neutral[500],
    card: colors.white,
    skeleton: '#ece8df',
  },
  dark: {
    mg: colors.primary[300],
    mgInk: colors.primary[200],
    onMg: '#161314',
    mgTint: colors.primary[900],
    mgTint2: colors.primary[800],
    mgSub: colors.primary[300],
    mgDot: colors.primary[800],
    page: '#161314',
    card: '#242022',
    skeleton: '#332c30',
  },
} as const satisfies Record<'light' | 'dark', DashboardColors>;

export function useDashboardColors(): DashboardColors {
  const colorScheme = useColorScheme();
  return colorScheme === 'dark' ? dashboardColors.dark : dashboardColors.light;
}
