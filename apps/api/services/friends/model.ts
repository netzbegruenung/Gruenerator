/**
 * Das Modell für den proaktiven Friend-Lauf — bewusst an `AI_LANES` vorbei
 * gepinnt, wie das Tagesbriefing (`services/briefing/model.ts`): ein kurzer,
 * strukturierter Aufruf je Person und Tag im Hintergrund, kein Chat-Turn.
 * Melious Gemma `:speed` (infercom/DE) ist dort gemessen schnell und billig;
 * ein Ausfall läuft über `GENERIC_FALLBACK`, und ein gescheiterter Lauf landet
 * als `failed` im Ledger, statt zu schreiben.
 */
export const FRIENDS_MODEL = { provider: 'melious', model: 'gemma-4-31b:speed' } as const;

/** Sampling-Schlüssel des Aufrufs (keine Zeile in `AI_LANES` — gepinnt). */
export const FRIENDS_LANE = 'friends';
