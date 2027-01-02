import { type SupportedLocale } from '@gruenerator/contracts';
import { Globe, type Image, Newspaper, PenLine, Receipt, Smartphone } from 'lucide-react';

export interface NewFeature {
  id: string;
  /** Goes into the composer as it stands, so the chat must be able to do it. */
  prompt: string;
  /** Shown instead of the prompt where the row is narrow. */
  short: string;
  icon: typeof Image;
  /** ISO day it became available: the newest stands first. */
  since: string;
  /** Last ISO day it is shown. */
  until: string;
  audience: SupportedLocale | 'all';
  /** Only for people who have this unlock: the chat cannot do it for the others. */
  requires?: 'sites';
}

/**
 * New features under the start composer. An entry disappears by itself after `until`.
 * What the chat cannot start with a prompt does not belong here but on „Was ist neu“
 * (documentation/docs/sonstiges/was-ist-neu.mdx).
 */
export const NEW_FEATURES: readonly NewFeature[] = [
  {
    id: 'website',
    prompt: 'Erstelle eine neue Website',
    short: 'Website',
    icon: Globe,
    since: '2026-12-29',
    until: '2027-01-31',
    audience: 'all',
    requires: 'sites',
  },
  {
    id: 'reisekosten',
    prompt: 'Erstelle meine Reisekostenabrechnung',
    short: 'Reisekosten',
    icon: Receipt,
    since: '2026-12-14',
    until: '2027-01-31',
    audience: 'de-DE',
  },
  {
    id: 'sharepic-story',
    prompt: 'Erstelle ein Sharepic als Story',
    short: 'Story',
    icon: Smartphone,
    since: '2026-12-08',
    until: '2027-01-31',
    audience: 'all',
  },
  {
    id: 'briefing',
    prompt: 'Was ist heute politisch wichtig?',
    short: 'Lage des Tages',
    icon: Newspaper,
    since: '2026-12-03',
    until: '2027-01-31',
    audience: 'all',
  },
  {
    id: 'leichte-sprache',
    prompt: 'Schreibe einen Text in Leichter Sprache',
    short: 'Leichte Sprache',
    icon: PenLine,
    since: '2026-11-27',
    until: '2027-01-31',
    audience: 'all',
  },
];

export function visibleNewFeatures(
  features: readonly NewFeature[],
  viewer: { today: string; locale: SupportedLocale; canSeeSites: boolean }
): NewFeature[] {
  return features
    .filter(
      (f) =>
        f.since <= viewer.today &&
        viewer.today <= f.until &&
        (f.audience === 'all' || f.audience === viewer.locale) &&
        (f.requires !== 'sites' || viewer.canSeeSites)
    )
    .sort((a, b) => b.since.localeCompare(a.since));
}
