/**
 * Wie lange ein Anbieter einen Prompt einliest, bevor er das erste Byte
 * streamt — gemessen, nicht geschätzt.
 *
 * Unsere Stream-Fristen messen SCHWEIGEN (`createIdleDeadline`): ein Lauf, der
 * eine Weile nichts liefert, gilt als hängend und geht an die Ausweich-Lane.
 * Mistral und Melious schweigen aber während des Einlesens vollständig — kein
 * Denk-Delta, kein Leer-Chunk. Ohne Zuschlag riss die 20-s-Frist deshalb bei
 * Ultra schon ab ~100k Eingabe-Tokens, und ein Zug, den Mistral sauber
 * beantwortet hätte, landete bei Gemma mit 128k: das grosse Fenster der Lane
 * stand nur auf dem Papier.
 *
 * Gemessen am 22.10.2026 mit Prod-Schlüsseln, gestreamt, Nadel bei 60 % der
 * Tiefe in echter Doku-Prosa, jedes Mal gefunden (Sekunden bis zum ersten
 * Denk- oder Text-Delta):
 *
 *   mistral-large-4        97.493 tok → 17,3 s / 22,2 s
 *                         191.011 tok → 45,7 s   (≈ 4.200 tok/s, der langsamste Punkt)
 *                         241.041 tok → 35,3 s   (56k davon gecacht)
 *                         861.094 tok → 111,2 s
 *   deepseek-v4.1-flash   114.507 tok → 6,1 s
 *   (Melious)             884.661 tok → 52,9 s
 *   gemma-4-31b:balanced   33.212 tok → 13,4 s   (28.12.2026, ungecacht)
 *   (Melious; `:eco`       62.851 tok → 37,9 s
 *   liegt auf demselben    92.625 tok → 80,5 s
 *   Knoten)               117.557 tok → 121,3 s
 *   gemma-4-31b-it         33.156 tok → 6,9 s    (28.12.2026; der langsamste Punkt
 *   (Cortecs)              92.670 tok → 32,3 s    zählt, 118.566 kamen in 17,8 s)
 *   glm-5.3 (Melious)     513.156 tok → 101,5 s   (19.11.2026, nicht gestreamt,
 *                                                  50 Ausgabe-Tokens; ≈ 5.000 tok/s)
 *
 * Die Raten liegen unter dem langsamsten Messpunkt, und die Schätzung zählt mit
 * `CHARS_PER_TOKEN` (3,5) mehr Tokens als Mistrals Tokenizer an deutscher Prosa
 * (≈ 4,1) — beides macht den Zuschlag grosszügig. Er fängt das Einlesen, nicht
 * den Stillstand: die Grundfrist bleibt obendrauf.
 *
 * Die ersten `FREE_PROMPT_TOKENS` deckt die Grundfrist selbst (bei 4.000 tok/s
 * fünf Sekunden von zwanzig): ein gewöhnlicher Zug bekommt keinen Zuschlag, und
 * seine Fristen sind auf die Millisekunde die alten.
 *
 * Ohne Messung kein Zuschlag. Andere Anbieter bleiben bei 0, ihre Fristen
 * verhalten sich wie vorher.
 */
import { type LanguageModel, type ModelMessage } from 'ai';

import {
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_ECO,
} from '../../../services/ai/gemmaHosts.js';

/** Ohne Import aus messageHelpers.ts, damit Tests, die das Modul mocken, diesen
 *  Zuschlag nicht mit abschalten — dieselbe Zahl wie dort `CHARS_PER_TOKEN`. */
const CHARS_PER_TOKEN = 3.5;

const FREE_PROMPT_TOKENS = 20_000;

/** Schlüssel: Anbieter oder `anbieter/modell`; das Modell gewinnt. GLM-5.3
 *  (der Ausweich der Lane „Panda") liest halb so schnell wie DeepSeek ein und
 *  risse mit der Melious-Rate genau bei den grossen Kontexten, für die er
 *  einspringt. */
const PREFILL_TOKENS_PER_SECOND: Readonly<Record<string, number>> = {
  mistral: 4_000,
  melious: 10_000,
  'melious/glm-5.3': 4_500,
  [`melious/${GEMMA_31B_ON_MELIOUS.model}`]: 700,
  [`melious/${GEMMA_31B_ON_MELIOUS_ECO}`]: 700,
  [`cortecs/${GEMMA_31B_ON_CORTECS.model}`]: 3_000,
};

/** `mistral.chat` (AI-SDK-Provider) und `mistral` (Lane-Tabelle) sind derselbe Anbieter. */
function providerKey(provider: string): string {
  return provider.split('.')[0] ?? provider;
}

/** Zuschlag in ms für einen Prompt dieser Länge auf diesem Anbieter. */
export function prefillAllowanceMs(
  provider: string,
  promptChars: number,
  modelName: string | null = null
): number {
  const key = providerKey(provider);
  const rate =
    (modelName != null ? PREFILL_TOKENS_PER_SECOND[`${key}/${modelName}`] : undefined) ??
    PREFILL_TOKENS_PER_SECOND[key];
  const tokens = promptChars / CHARS_PER_TOKEN - FREE_PROMPT_TOKENS;
  if (!rate || tokens <= 0) return 0;
  return Math.ceil((tokens / rate) * 1000);
}

/** Zeichen, die der Anbieter einlesen muss: System-Prompt plus Verlauf. */
export function promptChars(
  system: string | null | undefined,
  messages: ReadonlyArray<{ content: ModelMessage['content'] | unknown[] }>
): number {
  let total = system?.length ?? 0;
  for (const m of messages) {
    if (typeof m.content === 'string') {
      total += m.content.length;
    } else if (Array.isArray(m.content)) {
      for (const part of m.content as unknown[]) {
        if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') {
          total += part.text.length;
        }
      }
    }
  }
  return total;
}

/** Anbieter eines Modell-Objekts der agentischen Schleife, normalisiert wie
 *  oben (`mistral.chat` → `mistral`). */
export function providerOfModel(model: LanguageModel): string {
  // `provider` fehlt bei Modell-Attrappen — wie in `modelLabel` (loopEngine.ts).
  const provider =
    typeof model === 'string'
      ? (model.split('/')[0] ?? '')
      : ((model.provider as string | undefined) ?? '');
  return providerKey(provider);
}

/** Modellname eines Modell-Objekts der agentischen Schleife (`melious/glm-5.3`
 *  → `glm-5.3`); leer bei Modell-Attrappen ohne `modelId`. */
export function modelNameOfModel(model: LanguageModel): string {
  if (typeof model === 'string') return model.slice(model.indexOf('/') + 1);
  return (model.modelId as string | undefined) ?? '';
}

/** Derselbe Zuschlag für ein Modell-Objekt der agentischen Schleife. `toolChars`
 *  sind die mitgeschickten Werkzeug-Schemata (`toolSchemaChars`): der Anbieter
 *  liest sie wie Text ein. */
export function prefillAllowanceForModel(
  model: LanguageModel,
  system: string | null | undefined,
  messages: readonly ModelMessage[],
  toolChars = 0
): number {
  return prefillAllowanceMs(
    providerOfModel(model),
    promptChars(system, messages) + toolChars,
    modelNameOfModel(model)
  );
}
