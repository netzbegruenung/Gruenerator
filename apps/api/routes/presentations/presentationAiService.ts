/**
 * Presentation AI service
 *
 * Turns a natural-language deck-edit request into a list of structured
 * presentation operations (PresentationOperation[]). The operations are applied
 * CLIENT-SIDE by the presentations editor against the deck's Y.Doc — this
 * service only plans them.
 *
 * Mirrors sheets/sheetAiService.ts (plan-then-apply, plain JSON, no streaming),
 * routed through the facade (lane `editor_ops_presentation`) rather than
 * calling the AI SDK directly — see services/ai/generate.ts. The forced
 * single tool call lives in services/ai/forcedToolCall.ts, shared with
 * boardAiService.ts. As with the sheet lane, a lane
 * always carries the facade's generic fallback chain: an unavailable Mistral
 * now falls back to cortecs/melious instead of the previous pinned,
 * chain-less "fail loudly" (#3426).
 */

import {
  getPresentationBrandTheme,
  presentationOperationSchema,
  type PresentationOperation,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { runForcedToolCall } from '../../services/ai/forcedToolCall.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('PresentationAI');

export const buildStrictPrompt = (brand?: string | null): string => {
  const theme = getPresentationBrandTheme(brand);
  const palette = theme.aiPalette.join(', ');
  const neutral = theme.brand === 'neutral';
  const colour = neutral ? theme.defaultAccent : '#316049';
  return `Du übersetzt die Anfrage einer Person in Präsentations-Operationen, indem du das Tool applyPresentationOperations aufrufst.

Du MUSST NUR mit einem Aufruf von applyPresentationOperations mit { "operations": [ ... ] } antworten.

Der AKTUELLE FOLIEN-ZUSTAND unten nummeriert die Folien fortlaufend (Folie 1, Folie 2, …). Adressiere Folien IMMER über diese 1-basierte Nummer.

Erlaubte Operationstypen (jedes Objekt braucht ein "type"-Feld):
- { "type": "add_slide", "layout": "title|content|split|quote|image|code", "title": "…", "body": "Markdown …", "notes"?: "…", "at"?: 3, "fontSize"?: "l" }
    // Fügt eine neue Folie hinzu. "at" ist die 1-basierte Einfügeposition; ohne "at" wird ans Ende angehängt.
    // "body" ist Markdown — nutze "- " für Aufzählungen. Halte Folien knapp (Stichpunkte, kein Fließtext).
- { "type": "update_slide", "slide": 2, "title"?: "…", "body"?: "…", "notes"?: "…", "layout"?: "content", "variant"?: 0, "fontSize"?: "l", "textAlign"?: "center", "transition"?: "fade", "fragments"?: true, "autoAnimate"?: true, "hidden"?: false, "background"?: "${colour}", "codeLanguage"?: "typescript" }
    // Ändert NUR die angegebenen Felder von Folie "slide". Weggelassene Felder bleiben unverändert.
    // "variant": Design-Variante innerhalb des Layouts (0–2). title: 0 Klassisch / 1 Geteilt / 2 Sand;
    //   content: 0 Liste / 1 Karten / 2 Nummeriert; quote: 0 ${neutral ? 'Farbe' : 'Grün'} / 1 Sand; image: 0 Groß / 1 Geteilt.
    // "background": CSS-Farbe (${colour}), Bild-URL oder "linear-gradient(...)".
    // "fragments": Aufzählungspunkte schrittweise einblenden. "autoAnimate": Elemente zur nächsten Folie morphen.
    // "hidden": Folie in der Präsentation überspringen (nicht löschen). "codeLanguage": nur für layout "code".
    // "fontSize": Schriftgröße der Folie: "auto" (Standard: automatisch einpassen) | "xs" | "s" | "m" | "l" | "xl".
    //   Bei Wünschen wie "Text größer/kleiner" nutzen; "auto" setzt auf automatische Anpassung zurück.
    // "textAlign": Textausrichtung, NUR für layout "title" und "quote": "auto" (Standard der Variante) | "left" | "center" | "right".
    //   Bei Wünschen wie "zentrieren" oder "rechtsbündig" nutzen; "auto" übergibt die Ausrichtung wieder der Variante.
- { "type": "delete_slide", "slide": 4 }
- { "type": "move_slide", "from": 5, "to": 2 }
- { "type": "set_deck_option", "defaultTransition"?: "none|fade|slide|convex|concave|zoom", "autoSlide"?: 0, "loop"?: false, "slideNumber"?: false, "accentColor"?: "${theme.defaultAccent}" }
    // "autoSlide": automatischer Folienwechsel nach N Millisekunden (0 = aus). "loop": Endlosschleife. "slideNumber": Foliennummern zeigen.
    // "accentColor": Marken-Akzentfarbe der gesamten Präsentation (${neutral ? 'Farbtöne' : 'Grün-Töne'}: ${palette}).

REGELN:
- Layouts: "title" = Titelfolie (Deckblatt), "content" = Titel + Aufzählung, "split" = zweispaltig, "quote" = Zitat, "image" = Bildfolie, "code" = Quellcode (body = Code, codeLanguage setzen).
- Markdown-Tabellen ("| Spalte | Spalte |") sind erlaubt, höchstens 4 Spalten — für Gegenüberstellungen mit gleichartigen Feldern. Fließende Aussagen bleiben eine Aufzählung.
- Bilder als "![Beschreibung](URL)" im body, NUR mit einer URL, die bereits in der Präsentation oder in der Anfrage steht. Niemals eine URL erfinden — eine geratene Adresse landet als kaputtes Bild auf der Folie. Die Beschreibung ist der Alternativtext und darf nicht leer sein.
- Für mathematische Formeln LaTeX zwischen $…$ direkt im Markdown-body verwenden.
- Die erste Folie einer Präsentation sollte layout "title" haben.
- Formuliere Inhalte auf Deutsch mit geschlechtergerechter Sprache (Genderstern *).
- Die Person fragt explizit nach einer Änderung — gib die Operationen aus, die sie umsetzen. Nur wenn die Anfrage wirklich unmöglich ist oder keine Änderung erfordert, gib ein leeres Array zurück.
- Gib NUR den Tool-Aufruf zurück. Keinen Fließtext.

BEISPIEL — die Person sagt "Füge am Ende eine Folie mit den drei wichtigsten Argumenten hinzu":
{ "operations": [ { "type": "add_slide", "layout": "content", "title": "Die drei wichtigsten Argumente", "body": "- Argument 1\\n- Argument 2\\n- Argument 3" } ] }`;
};

const TOOL_NAME = 'applyPresentationOperations';
const OPERATIONS_SCHEMA = z.object({ operations: z.array(z.unknown()).max(40) });

/**
 * Plan presentation operations for a user request. Returns a validated
 * PresentationOperation[] (possibly empty). Throws only on provider/model
 * failure.
 */
export async function generatePresentationOperations(opts: {
  userPrompt: string;
  presentationContext: string;
  referenceContent?: string | null;
  /** Deck country brand — steers the accent palette offered to the planner. */
  brand?: string | null;
}): Promise<PresentationOperation[]> {
  const { userPrompt, presentationContext, referenceContent, brand } = opts;

  const referenceSection = referenceContent?.trim()
    ? `\n\nRECHERCHIERTE QUELLEN (Faktenbasis für die Bearbeitung — übernimm konkrete Zahlen, Namen und Fakten WÖRTLICH aus diesen Quellen; erfinde keine Beispielwerte):\n<recherchierte_quellen>\n${referenceContent.trim().slice(0, 8000)}\n</recherchierte_quellen>`
    : '';

  const system = `${buildStrictPrompt(brand)}\n\nAKTUELLER FOLIEN-ZUSTAND:\n${presentationContext.slice(0, 24_000)}${referenceSection}`;

  const toolInput = await runForcedToolCall({
    lane: 'editor_ops_presentation',
    system,
    prompt: userPrompt,
    toolName: TOOL_NAME,
    // Deliberately lenient (`z.unknown()` items): a single malformed op must
    // not make the whole tool call unusable. We validate each op ourselves
    // below against presentationOperationSchema and keep the good ones.
    toolDescription:
      'Apply a batch of presentation operations. Each item is one operation object with a "type" field (one of the operation types documented in the system prompt).',
    inputSchema: OPERATIONS_SCHEMA,
    temperature: 0.2,
  });

  const rawOps = toolInput ? (toolInput as { operations?: unknown[] }).operations : undefined;

  // Per-op validation: keep every valid operation, drop (and log) only the
  // malformed ones — one bad op must never silently discard a whole batch.
  const captured: PresentationOperation[] = [];
  const dropped: string[] = [];
  for (const raw of Array.isArray(rawOps) ? rawOps : []) {
    const parsed = presentationOperationSchema.safeParse(raw);
    if (parsed.success) captured.push(parsed.data);
    else
      dropped.push(
        `${parsed.error.issues[0]?.message ?? 'invalid'} :: ${JSON.stringify(raw).slice(0, 160)}`
      );
  }

  if (dropped.length > 0) {
    log.warn(
      `[PresentationAI] Dropped ${dropped.length} malformed operation(s): ${dropped.join(' | ')}`
    );
  }
  // `runForcedToolCall` already logs each failed attempt's stop_reason as it
  // happens; this summarizes what reached the validation step.
  if (captured.length === 0) {
    log.warn(
      `[PresentationAI] 0 operations for prompt "${userPrompt}" — toolCall=${toolInput ? 'yes' : 'no'}, ` +
        `rawOpsCount=${Array.isArray(rawOps) ? rawOps.length : 'n/a'}, dropped=${dropped.length}, ` +
        `contextChars=${presentationContext.length}`
    );
    // An empty list means „nothing to change“ to the callers; a change that was
    // planned and lost is a failure.
    if (dropped.length > 0) throw new Error('No valid presentation operation in the plan');
  }

  log.info(`[PresentationAI] Planned ${captured.length} operation(s) for prompt: "${userPrompt}"`);
  return captured;
}
