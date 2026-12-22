import { SPEED_ROUTE } from '../ai/tierRoutes.js';

/**
 * Das Modell für das Tagesbriefing — bewusst an `AI_LANES` vorbei gepinnt.
 *
 * Seit 18.12.2026 die Route „Speed" (`services/ai/tierRoutes.ts`): Mistral 5
 * Nano, Ausweich Gemma 4 bei Cortecs und Melious. Der persönliche Pfad wartet nicht auf die
 * Kette, sondern nimmt nach dem Timeout die feste Vorlage.
 */
export const BRIEFING_MODEL = SPEED_ROUTE;

/** Sampling-Schlüssel des Aufrufs (keine Zeile in `AI_LANES` — gepinnt). */
export const BRIEFING_LANE = 'briefing';
