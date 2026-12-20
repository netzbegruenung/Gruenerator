/**
 * Die Modelle des Sharepic-Entwurfs, ohne den Entwurfs-Agenten drumherum —
 * damit auch die Routing-Übersicht der Einstellungen sie lesen kann.
 */
import { GEMMA_31B_ON_MELIOUS_SPEED } from '../ai/gemmaHosts.js';
import { MISTRAL_5_NANO } from '../ai/models.js';

/**
 * Gemma 4 on Melious `:speed` (infercom, DE), thinking. Measured 09.11.2026 on 15
 * briefs with reasoning on: `:balanced` went to the FI node every time (~45 tok/s,
 * median 51 s per draft, two first drafts lost their whole budget to thinking);
 * `:speed` writes ~180–270 tok/s. Without reasoning Gemma needed twice the repair
 * rounds and gave up on „Grün.“. Same price per token on both flavors.
 */
export const PINNED = GEMMA_31B_ON_MELIOUS_SPEED;

/** Another model for a draft Gemma could not finish — not just its other host. Keeps
 *  its own low reasoning: the rescue is the fast way out, not a second long think.
 *  Mistral 5 Nano since 19.12.2026 (was Large 4); the Balanced route's own Gemma
 *  stage would be the family that just failed, so the rescue skips it. */
// Nur `{provider, model}`: der Katalogeintrag trägt auch `contextWindow`, das
// in `pinned` nichts verloren hat.
export const RESCUE = { provider: MISTRAL_5_NANO.provider, model: MISTRAL_5_NANO.model } as const;
