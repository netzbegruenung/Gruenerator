/**
 * Reine IdP → Land-Tabelle — ausgelagert aus `localeSync.ts`, damit die
 * Modellkosten-Regel (`services/ai/modelCostPolicy.ts`) sie importieren kann,
 * ohne über `localeSync` die Datenbank- und Redis-Importe mitzuziehen.
 *
 * Zwei der drei Keycloak-IdPs nennen ein Land, einer nicht:
 *
 *   keycloak-gruene-at       → de-AT   (Die Grünen Österreich)
 *   keycloak-gruenes-netz    → de-DE   (Grünes Netz, Bündnis 90/Die Grünen)
 *   keycloak-gruenerator       — kein Ländersignal; wird derzeit nicht genutzt
 *
 * Ein fehlender Eintrag ist eine Aussage („dieser IdP sagt nichts über das
 * Land"), kein Loch, das mit Deutschland gestopft werden darf.
 */

export type SupportedLocale = 'de-DE' | 'de-AT';

export const PROVIDER_LOCALE: Record<string, SupportedLocale> = {
  'keycloak-gruene-at': 'de-AT',
  'keycloak-gruenes-netz': 'de-DE',
};
