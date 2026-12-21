/**
 * Nowtricity: der aktuelle Strommix eines Landes in g CO₂eq/kWh
 * (https://www.nowtricity.com/api/). Nur Anzeige in Einstellungen → KI-Modelle,
 * keine Grundlage für Noten oder Buchhaltung.
 *
 * Eine Stunde Cache je Land und Worker: der kommerzielle Schlüssel erlaubt
 * 200 Anfragen pro Stunde, und die Werte ändern sich stündlich. Ohne
 * Schlüssel, bei einem Fehler oder bei veralteten Daten (`outdated`) kommt
 * `null` — die Einstellungen zeigen dann das Jahresmittel.
 */
import { z } from 'zod';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('nowtricity');

const BASE = 'https://www.nowtricity.com/api';
const TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 4000;

/** Die Länder, in denen wählbare Modelle rechnen — Nowtricitys Ids. */
export type NowtricityCountry = 'germany' | 'france' | 'sweden' | 'finland';

const responseSchema = z.object({
  emissions: z.object({
    value: z.number(),
    dateUTC: z.string(),
    outdated: z.boolean().optional(),
  }),
});

export interface LiveGrid {
  value: number;
  at: string;
}

const cache = new Map<NowtricityCountry, { at: number; value: LiveGrid | null }>();

export async function currentGridIntensity(country: NowtricityCountry): Promise<LiveGrid | null> {
  const key = env.NOWTRICITY_API_KEY;
  if (!key) return null;
  const hit = cache.get(country);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value: LiveGrid | null = null;
  try {
    const res = await fetch(`${BASE}/current-emissions/${country}/`, {
      headers: { 'X-Api-Key': key, 'User-Agent': 'Gruenerator/1.0' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      const body = responseSchema.parse(await res.json());
      if (!body.emissions.outdated) {
        value = { value: body.emissions.value, at: body.emissions.dateUTC };
      }
    } else {
      log.warn(`current-emissions/${country}: HTTP ${res.status}`);
    }
  } catch (err) {
    log.warn(`current-emissions/${country} failed:`, err);
  }
  // Auch ein Fehlschlag wird eine Stunde gemerkt: sonst hämmerte jede
  // Einstellungsseite bei einem Ausfall auf das Stundenlimit.
  cache.set(country, { at: Date.now(), value });
  return value;
}

/** Nur für Tests. */
export function resetNowtricityCache(): void {
  cache.clear();
}
