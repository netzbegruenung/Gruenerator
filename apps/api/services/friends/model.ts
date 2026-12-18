import { SPEED_ROUTE } from '../ai/tierRoutes.js';

/**
 * Das Modell für den proaktiven Friend-Lauf — bewusst an `AI_LANES` vorbei
 * gepinnt, wie das Tagesbriefing (`services/briefing/model.ts`): ein kurzer,
 * strukturierter Aufruf je Person und Tag im Hintergrund, kein Chat-Turn.
 * Route „Speed" (`services/ai/tierRoutes.ts`, Mistral 5 Nano, Ausweich Gemma 4
 * `:speed`); ein gescheiterter Lauf landet als `failed` im Ledger, statt zu
 * schreiben.
 */
export const FRIENDS_MODEL = SPEED_ROUTE;

/** Sampling-Schlüssel des Aufrufs (keine Zeile in `AI_LANES` — gepinnt). */
export const FRIENDS_LANE = 'friends';
