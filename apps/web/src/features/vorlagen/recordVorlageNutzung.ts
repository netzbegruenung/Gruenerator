import { type VorlageNutzungArt } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';

/**
 * Counts one use of a Vorlage for the anonymous admin statistics. Fire and
 * forget: a count that fails must never stand in the way of the Vorlage.
 */
export function recordVorlageNutzung(art: VorlageNutzungArt, id: string): void {
  getContractsClient()
    .sharepicVorlagen.nutzung({ body: { art, id } })
    .catch((error: unknown) => console.warn('[Vorlagen] Nutzung nicht gezählt', error));
}
