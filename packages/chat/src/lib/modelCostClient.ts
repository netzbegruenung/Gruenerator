/**
 * Client-Seite der DE-Modellkosten-Regel (Plan
 * `docs/superpowers/plans/2026-12-15-de-modellkosten.md`).
 *
 * Serverseitig ist die Regel die harte Grenze (Large 4 für DE-Konten ausserhalb
 * der BGSt nur bei ausdrücklicher Ultra-Wahl). Hier im Client geht es um die
 * sichtbare Bedienung: Ultra nur für eine Nachricht aktiv lassen und danach
 * auf „Automatisch" zurückfallen, und eine gespeicherte Ultra-Voreinstellung
 * bei der Umstellung zurücksetzen.
 *
 * Das Land kennt der Client nur näherungsweise (Instanz + Locale); die
 * serverseitige Auswertung über die verknüpften Anmeldeanbieter bleibt
 * autoritativ — ein Wechsel der Oberflächensprache schaltet hier nichts frei.
 */

import { getPinnedLocale, isModelCostExempt } from '@gruenerator/shared/instances';

import { useUserProfileStore } from '../stores/userProfileStore.js';

import { getMentionInstance } from './instanceState.js';
import { getMentionLocale } from './mentionables.js';

/**
 * Ist dieser Client von der DE-Modellkosten-Regel betroffen (Näherung:
 * Instanz nicht ausgenommen + Locale de-DE)?
 */
export function isDeModelCostClient(): boolean {
  const instanceId = getMentionInstance();
  if (isModelCostExempt(instanceId)) return false;
  const locale = getPinnedLocale(instanceId) ?? getMentionLocale();
  return locale === 'de-DE';
}

/**
 * Ist nach dieser Nachricht das Ultra-One-Shot-Reset fällig? (Plan
 * 2026-12-15-de-modellkosten.md: Ultra gilt nur für EINE Nachricht — auf ALLEN
 * Plattformen, also Web, Mobile und Editor-Surfaces.)
 *
 * Ob das Konto von der Regel betroffen ist, entscheidet die SERVSERSEITIG
 * ermittelte Kostenregel (`userProfileStore.modelCostRestricted`, aus der
 * user-defaults-Antwort) — autoritativ. Die frei einstellbare UI-Locale darf
 * den Reset nicht umgehen (deutsches Konto mit de-AT-Oberfläche, Review #6639
 * Runde 5). Erst wenn der Serverwert noch nicht geladen ist, Fallback über die
 * Locale-Näherung.
 */
export function isOneShotUltraResetDue(
  selectedModel: string,
  selectedModelSource: 'user' | 'restored'
): boolean {
  if (selectedModel !== 'gruenerator-ultra' || selectedModelSource !== 'user') return false;
  const serverRestricted = useUserProfileStore.getState().modelCostRestricted;
  return serverRestricted ?? isDeModelCostClient();
}
