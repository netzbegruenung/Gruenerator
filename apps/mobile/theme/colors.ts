/**
 * Grünerator color system for React Native
 * Converted from variables.css
 */

export const colors = {
  // Base Colors
  black: '#000000',
  white: '#ffffff',

  // Primary Color System (Phtalo Green) - Primary digital interaction color
  primary: {
    50: '#F0F8F4',
    100: '#D8F0E6',
    200: '#B1E0C9', // Jet stream
    300: '#8AC9B0',
    400: '#6BAA91',
    500: '#52907A',
    600: '#316049', // Base "Deep moss green" color
    700: '#285040',
    800: '#1F3F33',
    900: '#1A332A',
    950: '#123624', // Phtalo green
  },

  // Secondary Color System ("Eucalyptus")
  secondary: {
    50: '#F0F4F3',
    100: '#D5E1DC',
    200: '#BACEC6',
    300: '#A0BBB0',
    400: '#85A899',
    500: '#6A9583',
    // Base "Eucalyptus" color, um 4 % Helligkeit abgedunkelt (war #5F8575),
    // gleichgezogen mit variables.css im Web. Weiß darauf erreichte 4,12:1
    // statt der nötigen 4,5:1 — davon betroffen sind der primäre Button und
    // die Blase jeder gesendeten Chat-Nachricht. Jetzt 4,65:1.
    600: '#587C6D',
    700: '#445F54',
    800: '#31453C',
    900: '#1E2A25',
    950: '#0B0F0D',
  },

  // Grey Color System
  grey: {
    50: '#f9f9f9',
    100: '#efefef',
    200: '#dcdcdc',
    300: '#bdbdbd',
    400: '#989898',
    500: '#7c7c7c',
    600: '#656565',
    700: '#525252',
    800: '#464646',
    900: '#3d3d3d',
    950: '#262626',
  },

  // Neutral Color System ("Sand")
  neutral: {
    500: '#f8f4ec',
    600: '#F5F1E9', // Base "Sand" color
    700: '#e8e0d4',
  },

  // Semantic Colors (flat for direct access)
  semantic: {
    error: '#D32F2F',
    success: '#52907A', // primary.500
    warning: '#FFA000',
    info: '#316049', // primary.600
  },

  // Error Color System
  error: {
    50: '#FEF2F2',
    100: '#FEE2E2',
    200: '#FECACA',
    300: '#FCA5A5',
    400: '#F87171',
    500: '#EF4444',
    600: '#DC2626',
    700: '#B91C1C',
    800: '#991B1B',
    900: '#7F1D1D',
    950: '#450A0A',
  },

  // Legacy semantic (flat access)
  success: '#52907A', // primary.500
  warning: '#FFA000',
  info: '#316049', // primary.600

  // Legacy aliases
  klee: '#52907A', // primary.500
  eucalyptus: '#587C6D', // secondary.600
  sand: '#F5F1E9', // neutral.600
  tanne: '#005538', // Brand green (splash screen)

  // Alias for American spelling (gray = grey)
  gray: {
    50: '#f9f9f9',
    100: '#efefef',
    200: '#dcdcdc',
    300: '#bdbdbd',
    400: '#989898',
    500: '#7c7c7c',
    600: '#656565',
    700: '#525252',
    800: '#464646',
    900: '#3d3d3d',
    950: '#262626',
  },
} as const;

/**
 * Light theme semantic colors
 */
export const lightTheme = {
  background: colors.white,
  backgroundAlt: colors.primary[50],
  backgroundSand: colors.neutral[600],
  surface: colors.grey[50],
  text: colors.grey[800],
  textSecondary: colors.grey[600],
  textGreen: colors.primary[600],
  link: colors.primary[600],
  /** The quieter green of the Friends page: switches, links, highlighted words. */
  eucalyptus: colors.secondary[600],
  border: 'rgba(0, 0, 0, 0.1)',
  // Eingabefelder füllen sich damit, ihr Platzhalter ist textSecondary: auf grey[200]
  // (#dcdcdc) erreichte er 4,25:1, auf grey[100] (#efefef) 5,07:1 (#6271).
  buttonBackground: colors.grey[100],
  buttonText: colors.black,
  card: colors.white,
  cardBorder: colors.grey[200],
} as const;

/**
 * Dark theme semantic colors
 */
export const darkTheme = {
  background: colors.grey[950],
  backgroundAlt: colors.grey[900],
  backgroundSand: colors.grey[800],
  surface: colors.grey[900],
  text: colors.grey[100],
  // grey[400] erreichte auf background (#262626) 3,31:1 und auf surface
  // (#3d3d3d) 3,76:1 — beides unter 4,5:1 (WCAG 1.4.3). Eine Rampenstufe
  // heller genuegt: 8,05:1 bzw. 5,78:1. Mobile braucht dafuer eine andere
  // Stufe als das Web, weil grey[900] hier #3d3d3d ist und dort #2e2e2e.
  textSecondary: colors.grey[300],
  // primary[400] erreichte auf surface/card (#3d3d3d) 4,03:1 und auf
  // buttonBackground/backgroundSand (#464646) 3,50:1. primary[300]: 5,72:1 bzw. 4,97:1.
  textGreen: colors.primary[300],
  link: colors.primary[300],
  eucalyptus: colors.secondary[300],
  border: 'rgba(255, 255, 255, 0.1)',
  buttonBackground: colors.grey[800],
  buttonText: colors.white,
  card: colors.grey[900],
  cardBorder: colors.grey[700],
} as const;

export type Theme = { readonly [K in keyof typeof lightTheme]: string };
