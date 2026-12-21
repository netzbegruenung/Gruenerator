/**
 * Welche System-Notebooks (Parteiprogramm, Landesverband, Parlamente …) eine Inhaber*in ihrem
 * Chatbot freigeben darf. Dieselbe Regel wie `isForAudience` im Marktplatz: Inhalte für das Land
 * der Person oder für beide. Eine Quelle für die Einstellungen, die Chat-/MCP-Werkzeuge und die
 * Antwort (`botAccess.ts`), damit keine Tür mehr freigibt als die andere.
 *
 * Obergrenze: eigene und System-Notebooks zählen zusammen gegen `SITE_CHATBOT_LIMITS.notebooksMax`
 * (3). Jede Quelle kostet eine Suche je Frage; eine zweite, kleine Kappe nur für Systemsammlungen
 * hätte die Einstellung verdoppelt, ohne dass ein Chatbot aus mehr als drei Quellen besser antwortet.
 */
import {
  getMcpExposedCollections,
  getSearchableSystemCollectionIds,
  isSystemCollectionId,
} from '../../../config/systemCollectionsConfig.js';

export type ReleaseAudience = 'de-DE' | 'de-AT';

/** `profiles.locale`; wer nichts eingestellt hat, ist `de-DE` (wie `buildMarketplaceContext`). */
export const audienceOfLocale = (locale: string | null | undefined): ReleaseAudience =>
  locale === 'de-AT' ? 'de-AT' : 'de-DE';

export interface SystemNotebookOption {
  id: string;
  name: string;
  description: string;
}

/** Ruhende Sammlung (siehe CLAUDE.md): nie anbieten. */
const NEVER_RELEASED = new Set(['satzungen-system']);

function releasable(audience: ReleaseAudience): SystemNotebookOption[] {
  const searchable = new Set(getSearchableSystemCollectionIds());
  const country = audience === 'de-AT' ? 'AT' : 'DE';
  return getMcpExposedCollections()
    .filter(
      (c) =>
        searchable.has(c.id) &&
        !NEVER_RELEASED.has(c.id) &&
        !c.agentOnly &&
        (c.country === undefined || c.country === country)
    )
    .map((c) => ({ id: c.id, name: c.name, description: c.description }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Die System-Notebooks, die diese Zielgruppe freigeben darf, nach Name. */
export function releasableSystemNotebooks(audience: ReleaseAudience): SystemNotebookOption[] {
  return releasable(audience);
}

export function isReleasableSystemNotebook(id: string, audience: ReleaseAudience): boolean {
  return releasable(audience).some((c) => c.id === id);
}

/** Eigene Notebooks (UUID) und Systemsammlungen einer gespeicherten Liste, Reihenfolge bleibt. */
export function splitNotebookIds(ids: readonly string[]): { own: string[]; system: string[] } {
  const own: string[] = [];
  const system: string[] = [];
  for (const id of ids) (isSystemCollectionId(id) ? system : own).push(id);
  return { own, system };
}
