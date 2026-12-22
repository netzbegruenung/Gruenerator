/**
 * Welche Modelle Sharepics entwerfen dürfen — die Wahl unter Einstellungen →
 * KI-Modelle. Der erste Eintrag ist die Voreinstellung.
 *
 * Die Kennungen sind F0: sie stehen in `profiles.user_defaults.sharepic.model`.
 * Eine Kennung, die es nicht mehr gibt, liest sich als die Voreinstellung.
 *
 * Gemessen am 22.12.2026 mit neun Aufträgen: Flash braucht für ein Einzelbild
 * im Schnitt 15 s (Gemma 35 s) und für ein Karussell 33 s (Gemma 57 s), bei
 * etwa gleichen Kosten. Nur Flash schaffte alle neun.
 */
import { GEMMA_31B_ON_MELIOUS_SPEED } from './gemmaHosts.js';
import { MISTRAL_5_FLASH, MISTRAL_5_NANO, type ModelRef } from './specs.js';

const FLASH = { provider: MISTRAL_5_FLASH.provider, model: MISTRAL_5_FLASH.model } as const;
const NANO = { provider: MISTRAL_5_NANO.provider, model: MISTRAL_5_NANO.model } as const;

export interface SharepicModel {
  readonly id: string;
  readonly name: string;
  readonly ref: ModelRef;
  /** Schreibt einen Entwurf, den dieses Modell nicht fertig bekommt: immer eine andere Familie. */
  readonly rescue: ModelRef;
}

export const SHAREPIC_MODELS = [
  {
    id: 'mistral-flash',
    name: 'Mistral 5 Flash',
    ref: FLASH,
    rescue: GEMMA_31B_ON_MELIOUS_SPEED,
  },
  { id: 'gemma-speed', name: 'Gemma 4 Speed', ref: GEMMA_31B_ON_MELIOUS_SPEED, rescue: NANO },
] as const satisfies readonly SharepicModel[];

export type SharepicModelId = (typeof SHAREPIC_MODELS)[number]['id'];

/** Das gewählte Modell; Unbekanntes oder Fehlendes ist die Voreinstellung. */
export function sharepicModelFor(id: unknown): SharepicModel {
  return SHAREPIC_MODELS.find((m) => m.id === id) ?? SHAREPIC_MODELS[0];
}
