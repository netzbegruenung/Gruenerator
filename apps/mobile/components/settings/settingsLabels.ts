import { type ThemeMode } from '../../stores/preferencesStore';

export type Locale = 'de-DE' | 'de-AT';

export const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'Hell',
  dark: 'Dunkel',
  system: 'Automatisch',
};

export const LOCALE_OPTIONS: readonly { value: Locale; label: string; language: string }[] = [
  { value: 'de-DE', label: 'Deutschland', language: 'Deutsch (Deutschland)' },
  { value: 'de-AT', label: 'Österreich', language: 'Deutsch (Österreich)' },
];

export const LOCALE_LABELS: Record<Locale, string> = {
  'de-DE': 'Deutschland',
  'de-AT': 'Österreich',
};
