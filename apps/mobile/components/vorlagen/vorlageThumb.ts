import {
  printVorlageThumbPath,
  sharepicVorlageThumbPath,
  type PrintVorlage,
  type SharepicVorlage,
} from '@gruenerator/contracts';
import { type ImageSource } from 'expo-image';

import { resolveChatUrl } from '../../services/chatApiUrl';

/** The thumb endpoint needs the session; expo-image sends no cookie, so the bearer goes along. */
export function vorlageThumbSource(
  id: string,
  seite: number,
  token: string,
  version?: string
): ImageSource {
  return {
    uri: resolveChatUrl(sharepicVorlageThumbPath(id, seite, version)),
    headers: { Authorization: `Bearer ${token}` },
  };
}

/** Front page of a print Vorlage; same session rule as `vorlageThumbSource`. */
export function printVorlageThumbSource(id: string, token: string, version?: string): ImageSource {
  return {
    uri: resolveChatUrl(printVorlageThumbPath(id, 1, version)),
    headers: { Authorization: `Bearer ${token}` },
  };
}

/** Width over height of a print Vorlage, from its format id (trim sizes in mm). */
export function printAspectRatio(vorlage: PrintVorlage): number {
  const format: string = vorlage.spec.format;
  if (format === 'print-visitenkarte-quer') return 85 / 55;
  if (format === 'print-visitenkarte-hoch') return 55 / 85;
  if (format === 'print-flyer-dinlang') return 99 / 210;
  if (format === 'print-grossflaeche') return 356 / 252;
  if (format === 'print-citylight') return 1185 / 1750;
  return format.endsWith('-quer') ? Math.SQRT2 : 1 / Math.SQRT2;
}

/** Width over height of the slides — 4:5 unless the spec says the taller 3:4. */
export function vorlageAspectRatio(vorlage: SharepicVorlage): number {
  return vorlage.spec.format === 'post-portrait-tall' ? 3 / 4 : 4 / 5;
}
