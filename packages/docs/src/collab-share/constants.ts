import { type ShareMode, type SharePermissionLevel } from './types.js';

export const SHARE_MODE_OPTIONS: { value: ShareMode; label: string; description: string }[] = [
  {
    value: 'private',
    label: 'Privat',
    description: 'Nur eingeladene Personen und Projekte haben Zugriff',
  },
  {
    value: 'authenticated',
    label: 'Mit Anmeldung',
    description: 'Jeder angemeldete Nutzer mit dem Link kann zugreifen',
  },
  {
    value: 'public',
    label: 'Öffentlich',
    description: 'Jeder mit dem Link kann ohne Anmeldung zugreifen',
  },
];

let publicSharing = true;

/** For hosts without public content: no „Öffentlich“, and links need an account. */
export function setPublicSharing(enabled: boolean): void {
  publicSharing = enabled;
}

/** The share modes as this host offers them. */
export function shareModeOptions(): typeof SHARE_MODE_OPTIONS {
  if (publicSharing) return SHARE_MODE_OPTIONS;
  return SHARE_MODE_OPTIONS.filter((o) => o.value !== 'public').map((o) =>
    o.value === 'authenticated' ? { ...o, label: 'Alle mit Link und Konto' } : o
  );
}

export const PERMISSION_LEVEL_LABELS: Record<SharePermissionLevel, string> = {
  owner: 'Eigentümer*in',
  editor: 'Bearbeiter*in',
  viewer: 'Betrachter*in',
};
