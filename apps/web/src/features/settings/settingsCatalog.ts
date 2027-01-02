/**
 * The row-label catalog now lives in `@gruenerator/shared/settings`, because
 * mobile renders a deliberate subset of the same settings and needs the same
 * wording. See that file for the rationale and for the `platforms` field.
 *
 * This module stays as the web-side entry point so the tabs keep importing from
 * one place. It also narrows the catalog to the product being built: rows of
 * features the product does not serve are gone, and wording that names the
 * Grünerator is replaced.
 */
import {
  getSettingsEntry as catalogEntry,
  settingsForPlatform as catalogForPlatform,
  type SettingsCatalogEntry,
} from '@gruenerator/shared/settings';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '@/config/product';

export { SETTINGS_CATALOG, type SettingsCatalogEntry } from '@gruenerator/shared/settings';

const GRUENERATOR_ONLY_ROWS: ReadonlySet<string> = new Set([
  'allgemein.sprache',
  'allgemein.startlayout',
  'allgemein.startseite',
  'allgemein.stimme',
  'allgemein.geplanteAufgaben',
  'allgemein.touren',
  'allgemein.onboarding',
  'barrierefreiheit.seitenelemente',
  'benachrichtigungen.testmail',
  'datenschutz.sharepic-qualitaet',
  'friends.community',
  'konto.profilbild',
  // The Grünerator's chat channel and its Austrian mail address.
  'support.kontakt',
]);

const OTHER_PRODUCT_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'allgemein.konto':
    'Name, Benutzername und E-Mail stammen aus deinem Login und werden dort geändert',
  'datenschutz.gedaechtnis': `Was sich ${CURRENT_PRODUCT.name} über dich merkt`,
};

export function isSettingsRowOffered(id: string): boolean {
  return IS_GRUENERATOR || !GRUENERATOR_ONLY_ROWS.has(id);
}

const worded = (entry: SettingsCatalogEntry): SettingsCatalogEntry => {
  const description = IS_GRUENERATOR ? null : OTHER_PRODUCT_DESCRIPTIONS[entry.id];
  return description ? { ...entry, description } : entry;
};

export const getSettingsEntry = (id: string): SettingsCatalogEntry => worded(catalogEntry(id));

export const settingsForPlatform = (
  platform: Parameters<typeof catalogForPlatform>[0]
): SettingsCatalogEntry[] =>
  catalogForPlatform(platform)
    .filter((entry) => isSettingsRowOffered(entry.id))
    .map(worded);
