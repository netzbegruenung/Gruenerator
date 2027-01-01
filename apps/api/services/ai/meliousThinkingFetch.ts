import { contentAsToolCall, forcedToolAsJsonSchema } from './forcedToolJsonSchema.js';
import { captureMeliousImpact, meliousModelFromRequest } from './meliousImpact.js';

/**
 * Modelle, die bei Melious keine Werkzeugaufrufe können. `gemma-4-26b-a4b`
 * (Scaleway/FR), gemessen 28.10.2026: `tool_choice: 'required'` → HTTP 503
 * „The model returned an invalid tool call response", ein benanntes
 * `tool_choice` → Fliesstext ohne Aufruf. `response_format: json_schema` mit
 * demselben Schema liefert dagegen sauberes JSON. Umbau: `forcedToolJsonSchema.ts`.
 */
const NO_TOOL_CALL_MODELS: ReadonlySet<string> = new Set(['gemma-4-26b-a4b']);

/**
 * Melious' `gemma-4-31b` denkt OHNE Vorgabe (~470 Reasoning-Tokens, erstes
 * Antwort-Token nach ~4 s statt 0,2 s; Messreihe in openAiReasoningStream.ts).
 * Das gilt für alle Flavors — sie wählen den Upstream, nicht den Denk-Modus.
 *
 * Das Denken kommt als `reasoning_content`, das der Chat-Completions-Parser des
 * SDK nicht liest — es wäre unsichtbar und zählte trotzdem gegen `max_tokens`.
 * Deshalb `none`, sofern der Aufrufer nichts anderes verlangt. Wer denken will,
 * nimmt den Denk-Strom (`openAiReasoningStream.ts`); ein ausdrücklich gesetzter Wert wird hier nicht überschrieben, damit er nicht
 * still zum No-Op wird.
 *
 * Das Modell bleibt, wie die Anfrage es nennt, egal wie gross sie ist. Bis
 * 28.12.2026 ging ein Body ab ~108k Zeichen von `:balanced`/`:eco` auf `:speed`,
 * weil der damalige Knoten nur ~45k Tokens nahm. Heute nimmt der Knoten bis
 * ~131k, und `:speed` lehnt alles ab (#6876). Messreihe: `gemmaHosts.ts`.
 */
export const meliousFetch: typeof fetch = async (input, init) => {
  const logicalModel = meliousModelFromRequest(init?.body);
  let forcedTool: string | null = null;
  if (init?.body && typeof init.body === 'string') {
    try {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      if (parsed.model && parsed.messages) {
        if (parsed.reasoning_effort == null) parsed.reasoning_effort = 'none';
        forcedTool = forcedToolAsJsonSchema(parsed, NO_TOOL_CALL_MODELS);
        init = { ...init, body: JSON.stringify(parsed) };
      }
    } catch {
      // Non-JSON body (e.g. multipart upload), pass through unchanged
    }
  }
  // Die HTTP-Grenze ist der einzige Ort, an dem Melious' Umweltdaten überleben —
  // nicht-gestreamt im Body, gestreamt im letzten Chunk (seit Oktober 2026; bis
  // dahin fragte die Werkzeugphase nicht-gestreamt und spielte die Antwort als
  // Strom vor, nur um gemessen zu werden).
  const response = captureMeliousImpact(await fetch(input, init), logicalModel, init?.signal);
  if (forcedTool && response.ok) return contentAsToolCall(response, forcedTool);
  return response;
};
