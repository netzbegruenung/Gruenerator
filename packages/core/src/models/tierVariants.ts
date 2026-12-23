/**
 * Welche Modelle eine Stufe des Modellwählers fahren darf — die Wahl unter
 * Einstellungen → KI-Modelle. Der erste Eintrag ist der Primär der Route und
 * damit die Voreinstellung; jeder weitere passt zum Namen der Stufe (Speed
 * bleibt schnell, Ultra gründlich, Supergrün sparsam).
 *
 * Die Kennungen sind F0: sie stehen in `profiles.user_defaults.chat.tierModels`.
 * Ein Eintrag, den es nicht mehr gibt, fällt beim Lesen auf die Voreinstellung
 * zurück. Gesperrte Modelle (China-Sperre) gehören nicht hierher, ebenso wenig
 * Mistral-Modelle außer Mistral 5 Nano und Mistral 5 Flash: alle anderen
 * (Small, Medium 3.5, Large) gelten seit 20.12.2026 als veraltet.
 */
import {
  GEMMA_31B_ON_MELIOUS_SPEED,
  GEMMA_31B_ON_MELIOUS_SPEED_CONTEXT_WINDOW,
} from './gemmaHosts.js';
import { TIER_ROUTES } from './routes.js';
import { HETZNER_BIENENELFE } from './specs.js';

import type { ProviderName } from './providers.js';

export interface TierVariant {
  readonly id: string;
  readonly name: string;
  readonly provider: ProviderName;
  readonly model: string;
  readonly contextWindow: number;
}

function primary(tier: keyof typeof TIER_ROUTES, id: string, name: string): TierVariant {
  const route = TIER_ROUTES[tier];
  return {
    id,
    name,
    provider: route.provider,
    model: route.model,
    contextWindow: route.contextWindow,
  };
}

export const TIER_VARIANTS = {
  'gruenerator-small': [
    primary('gruenerator-small', 'gemma-eco', 'Gemma 4 Eco'),
    { id: 'bienenelfe', name: 'Bienenelfe 1', ...HETZNER_BIENENELFE },
  ],
  // „Ausgewogen“ (die Auto-Policy) antwortet auf dieser Stufe.
  'gruenerator-medium': [primary('gruenerator-medium', 'gemma-balanced', 'Gemma 4 Balanced')],
  'gruenerator-speed': [
    primary('gruenerator-speed', 'mistral-nano', 'Mistral 5 Nano'),
    {
      id: 'gemma-speed',
      name: 'Gemma 4 Speed',
      provider: GEMMA_31B_ON_MELIOUS_SPEED.provider,
      model: GEMMA_31B_ON_MELIOUS_SPEED.model,
      contextWindow: GEMMA_31B_ON_MELIOUS_SPEED_CONTEXT_WINDOW,
    },
  ],
  'gruenerator-ultra': [
    primary('gruenerator-ultra', 'mistral-flash', 'Mistral 5 Flash'),
    {
      // Seit 22.12.2026 anstelle von `amazon-ergo`, das Melious nicht mehr
      // führt. Cortecs vermittelt es nur an Nebius.
      id: 'inkling-small',
      name: 'Inkling 2 Small',
      provider: 'cortecs',
      model: 'inkling-2-small',
      // Der Katalog nennt 1M. Gemessen 22.12.2026: 130.043 Tokens in ~9 s, die
      // Nadel gefunden; mehr trägt das Modell (evals/models/results-2026-11-27.md),
      // aber mit Minuten Wartezeit.
      contextWindow: 128_000,
    },
  ],
} as const satisfies Partial<Record<keyof typeof TIER_ROUTES, readonly TierVariant[]>>;

export type TierWithVariants = keyof typeof TIER_VARIANTS;

export function hasTierVariants(id: string): id is TierWithVariants {
  return Object.hasOwn(TIER_VARIANTS, id);
}

/**
 * Die Lane-Kennung, unter der der Server eine gewählte Variante führt:
 * `<stufe>:<variante>`, die Voreinstellung bleibt die Stufe selbst.
 * Unbekannte Varianten fallen auf die Voreinstellung zurück.
 */
export function tierVariantLaneId(tier: TierWithVariants, variantId: unknown): string {
  const variants: readonly TierVariant[] = TIER_VARIANTS[tier];
  const index = variants.findIndex((v) => v.id === variantId);
  return index > 0 ? `${tier}:${variants[index]!.id}` : tier;
}

/** Die Stufe einer Lane-Kennung: `gruenerator-speed:gemma-speed` → `gruenerator-speed`. */
export function tierOfLaneId(id: string): string {
  const colon = id.indexOf(':');
  return colon === -1 ? id : id.slice(0, colon);
}

/** Die Lane, die „Ausgewogen“ (`auto`) oder eine leere Wahl beantwortet. */
function answeringLane(laneId: string | null | undefined): string {
  return !laneId || laneId === 'auto' ? 'gruenerator-medium' : laneId;
}

/**
 * Unter welchem Schlüssel die Nachdenk-Einstellung eines Modells steht
 * (`profiles.user_defaults.chat.reasoning`, F0): `<stufe>:<variante>`, auch für
 * die Voreinstellung der Stufe (die als bloße Stufe läuft, siehe
 * `tierVariantLaneId`); eine Stufe ohne Varianten (Panda, Test) heißt wie sie
 * selbst.
 */
export function reasoningKeyOf(laneId: string | null | undefined): string {
  const lane = answeringLane(laneId);
  return hasTierVariants(lane) ? `${lane}:${TIER_VARIANTS[lane][0].id}` : lane;
}

/**
 * Lanes ohne Nachdenken, egal was gespeichert ist: Speed soll sofort antworten,
 * Bienenelfe (auch hinter „Test“) denkt sonst über Kleinigkeiten bis an die
 * Frist (19.12.2026, Sharepic-Entwurf: 30–40k Zeichen).
 */
export function laneNeverThinks(laneId: string | null | undefined): boolean {
  const lane = answeringLane(laneId);
  const tier = tierOfLaneId(lane);
  return (
    tier === 'gruenerator-speed' ||
    tier === 'gruenerator-test' ||
    lane === 'gruenerator-small:bienenelfe'
  );
}

/**
 * Lanes mit einer echten Stufe über „Gründlich“. Gemessen 23.12.2026 an einem
 * Logikrätsel, je 3 Läufe, erzeugte Tokens im Mittel:
 *
 *   Mistral 5 Flash   low 780   high 1.480             max 2.990
 *   Inkling 2 Small   low 830   medium 1.030   high 2.430   max 1.800
 *   DeepSeek v4.1     low 840   medium 970     high 1.410   max 1.700 (streut)
 *
 * Gemma 4 kennt nur an und aus (Messreihe in openAiReasoningStream.ts, apps/api).
 */
const MAX_REASONING_LANES: ReadonlySet<string> = new Set([
  'gruenerator-ultra',
  'gruenerator-ultra:inkling-small',
  'gruenerator-panda',
]);

export function laneHasMaxReasoning(laneId: string | null | undefined): boolean {
  return MAX_REASONING_LANES.has(answeringLane(laneId));
}
