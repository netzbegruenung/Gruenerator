/**
 * Wohin ausweichen, wenn ein Modell gerade zäh ist.
 *
 * Zwei Quellen, in dieser Reihenfolge:
 *
 * 1. **Ein belegtes Geschwister** — dasselbe Modell bei einem anderen Anbieter,
 *    an denselben Prompts gegeneinander gemessen. Gleichwertigkeit ist hier
 *    nachgewiesen, nicht angenommen.
 * 2. **Die bestehende Fallback-Kette** (`cortecs → melious → mistral`), die heute
 *    schon greift, wenn ein Anbieter AUSFÄLLT. Sie ist für Ausfall gebaut und
 *    nicht für Gleichwertigkeit — ein Qualitätsunterschied ist also möglich.
 *    Bewusst angenommen: die Alternative ist nicht „dasselbe Modell", sondern
 *    „minutenlang warten".
 *
 * Nie ausgewichen wird auf ein Paar, das selbst als zäh vermerkt ist — sonst
 * schiebt eine anbieterweite Störung den Verkehr im Kreis.
 *
 * Und nie auf ein Modell, das der AUFRUFER für seinen Zweck ausschliesst:
 * `isAcceptable` reicht diese Frage von oben herein. Ohne sie war die Kette
 * blind — der Loop-Synth-Slot lehnt gpt-oss ausdrücklich ab (AVOID_AS_SYNTH in
 * autoPolicy.ts), aber die Ausweichkette landete bei zähem Primär auf
 * `litellm/verdigado-pro`, hinter dem am Proxy genau dieses Modell liegt. Die
 * Verbots-Entscheidung fiel eine Ebene HÖHER und wurde hier nie erneut
 * gestellt. Das Prädikat kommt als Argument statt als Import, damit diese
 * Datei die Policy-Ebene nicht kennen muss.
 */

import { createLogger } from '../../utils/logger.js';

import {
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_SPEED,
} from './gemmaHosts.js';
import { GENERIC_FALLBACK } from './lanes.js';
import { isModelSlow } from './modelHealth.js';
import { providerAllowedInChain } from './modelCostPolicy.js';
import { getDefaultModel, isProviderConfigured } from './providers.js';
import { PANDA_FALLBACK_MODEL, PANDA_LANE_MODEL } from './textModelPolicy.js';

import type { ProviderName } from './providers.js';

const log = createLogger('modelSiblings');

export interface ModelTarget {
  provider: ProviderName;
  model: string;
}

/**
 * Gemessen gleichwertige Paare. Ein Eintrag gehört zum MODELL, nicht zur Lane:
 * das dichte Gemma 4 31B bedient 15 Lanes in `lanes.ts`, die Antwortlane des
 * Chats, den Synth-Slot des Loops und die Stufen `heavy`/`pruefung` — ein
 * Eintrag deckt sie alle ab. Die Schlüssel werden deshalb AUS `gemmaHosts.ts`
 * gebaut und nicht abgetippt: ein Host-Wechsel dort zieht dieses Paar
 * automatisch mit, statt einen Schlüssel zurückzulassen, der nie mehr
 * getroffen wird.
 *
 * `gemma-4-26b-a4b-it` (über Cortecs, vermittelt nach Scaleway/Paris) gegen
 * das dichte `gemma4-31b`, gemessen am 01.08. an den echten Prompts der
 * Zwischenstufen und am 14.08. am echten Prüf-Prompt: gleiche Inhaltstreue,
 * rund doppelte Geschwindigkeit. Siehe den Doc-Block bei `heavy` und
 * `pruefung` in intermediateLanes.ts.
 *
 * Der Schlüssel trägt den LANE-Namen, nicht den Verarbeitungsort: seit dem
 * Umzug auf Cortecs am 21.08.2026 lautet er `cortecs/…`. Ein hier stehen
 * gebliebener `scaleway/…`-Schlüssel würde nie mehr getroffen — `pickHealthyTarget`
 * schlägt `${provider}/${model}` nach, und der Provider heisst jetzt anders.
 */
/**
 * Ob GreenPT die Zwischenstufe der Lane „Panda" sein darf.
 *
 * GreenPT führt `deepseek-v4.1-flash`, meldet es aber mit `owned_by: deepseek`
 * (Melious: `owned_by: melious`), und schon der ERSTE Aufruf kam am 01.10.2026
 * mit 11.520 gecachten Tokens zurück — das sieht nach einem geteilten
 * Upstream aus. Wo die Anfragen dort verarbeitet werden, ist nicht geklärt.
 * Bis GreenPT das schriftlich bestätigt, geht ein zäher DeepSeek-Primär an
 * Pandas eigenen Ausweich GLM-5.3 (`PANDA_FALLBACK_MODEL`, seit 19.11.2026;
 * vorher Ultra). Bewusst eine Konstante und kein Env-Schalter: wer sie umlegt, tut
 * es im Diff, mit der Bestätigung im PR.
 */
const GREENPT_DEEPSEEK_CLEARED = false;

const MODEL_SIBLINGS: Readonly<Record<string, ModelTarget>> = {
  // „Panda": nur in diese Richtung — GreenPT ist Ausweich, nie Primär.
  [`melious/${PANDA_LANE_MODEL}`]: GREENPT_DEEPSEEK_CLEARED
    ? { provider: 'greenpt', model: PANDA_LANE_MODEL }
    : { provider: 'melious', model: PANDA_FALLBACK_MODEL },
  // Das dichte 31B auf seinen beiden Hosts — dieselben GEWICHTE, nicht nur
  // dieselbe Familie. Gemessen 21.08.2026 am Prüf-Prompt: Inhaltstreue in 22
  // Läufen nicht unterscheidbar, Cortecs 210,7 gegen 81,3 tok/s bei 1122 gegen
  // 129 ms TTFT.
  // Ausdrücklich auf `{provider, model}` projiziert und nicht der ganze
  // `GemmaHost`: der trägt seit dem 25.08.2026 auch `contextWindow` und
  // `laneId`, und ein `ModelTarget` mit Extra-Feldern reist von hier aus
  // ungefragt in jeden Aufrufer weiter.
  //
  // Ein zäher `:balanced` geht zuerst an `:speed` — dieselben Gewichte bei
  // Melious, anderer Upstream (infercom/DE), am 06.11.2026 während einer
  // `:balanced`-Störung unverändert schnell (GEMMA_31B_ON_MELIOUS_SPEED). Ist
  // auch `:speed` zäh, folgt FALLBACK_CHAIN: Cortecs, dann Mistral.
  [`${GEMMA_31B_ON_MELIOUS.provider}/${GEMMA_31B_ON_MELIOUS.model}`]: {
    provider: GEMMA_31B_ON_MELIOUS_SPEED.provider,
    model: GEMMA_31B_ON_MELIOUS_SPEED.model,
  },
  [`${GEMMA_31B_ON_CORTECS.provider}/${GEMMA_31B_ON_CORTECS.model}`]: {
    provider: GEMMA_31B_ON_MELIOUS.provider,
    model: GEMMA_31B_ON_MELIOUS.model,
  },
  // `cortecs/gemma-4-26b-a4b-it` stand hier bis zum 21.08.2026 und ist WEG,
  // nicht vergessen: die Modell-ID ist über Cortecs unbedienbar geworden (der
  // einzige brauchbare Unterauftragnehmer verschwand aus dem Katalog, der
  // zweite ist quantisiert). Ein Geschwister, das auf ein totes Ziel zeigt, ist
  // schlimmer als keins — `pickHealthyTarget` weicht dann von einem trägen
  // Primär auf einen 404 aus.
};

/** `GENERIC_FALLBACK` aus lanes.ts — dieselbe Kette, nicht eine Abschrift davon.
 *  `litellm` stand hier bis zum 29.08.2026 an erster Stelle — und weil dieser
 *  Zweig `getDefaultModel(candidate)` nimmt, war das Ausweichziel eines zäh
 *  vermerkten Modells `verdigado-pro`, also gpt-oss. Genau der Weg, den das
 *  Veto weiter unten schon einmal zuschütten musste. Siehe
 *  ./litellmRetired.ts. */
const FALLBACK_CHAIN: readonly ProviderName[] = GENERIC_FALLBACK;

function usable(target: ModelTarget): boolean {
  return isProviderConfigured(target.provider) && !isModelSlow(target.provider, target.model);
}

/**
 * Ein brauchbares Ausweichziel — oder `null`, wenn keins übrig ist. Der
 * Aufrufer bleibt dann beim Primär: langsam ist besser als gar nicht.
 */
export function resolveAlternative(
  provider: string,
  model: string,
  isAcceptable: (target: ModelTarget) => boolean = () => true
): ModelTarget | null {
  const sibling = MODEL_SIBLINGS[`${provider}/${model}`];
  if (sibling && usable(sibling) && isAcceptable(sibling)) return sibling;

  // DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): im beschränkten
  // Kontext ist `mistral` als Ausweichziel ausgeschlossen (Provider-Default ist
  // Large 4) — sonst würde ein zäh vermerktes Modell leise auf Large 4 gehoben.
  for (const candidate of FALLBACK_CHAIN) {
    if (candidate === provider) continue;
    if (!providerAllowedInChain(candidate)) continue;
    const target = { provider: candidate, model: getDefaultModel(candidate) };
    if (usable(target) && isAcceptable(target)) return target;
  }
  return null;
}

/**
 * Das Paar, an das die Anfrage tatsächlich gehen soll.
 *
 * Der eine Konsultationspunkt: beide `getModel`-Implementierungen rufen das im
 * Kopf, damit ein vermerktes Modell gar nicht erst abgewartet wird. Ohne
 * Vermerk ändert sich nichts.
 */
export function pickHealthyTarget(
  provider: string,
  model: string,
  isAcceptable?: (target: ModelTarget) => boolean
): ModelTarget | null {
  if (!isModelSlow(provider, model)) return null;

  const alternative = resolveAlternative(provider, model, isAcceptable);
  if (!alternative) return null;

  log.info(
    `${provider}/${model} gilt als zäh — diese Anfrage geht an ${alternative.provider}/${alternative.model}`
  );
  return alternative;
}
