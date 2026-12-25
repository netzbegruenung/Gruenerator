/**
 * The type registry itself moved to `@gruenerator/shared/docs` — the chat's
 * "Dokument erstellt" card renders the same kinds and may not carry a second
 * colour/label table. Re-exported here so the docs feature keeps its familiar
 * import; what stays below is the composer's question detection, which is
 * web-only.
 */
export {
  ARTIFACT_TYPE_META,
  DOC_TYPE_META,
  subtypeToArtifactKind,
  subtypeToKind,
  type ArtifactKind,
  type DocKind,
  type DocTypeMeta,
} from '@gruenerator/shared/docs';

// Imperative openers that mark an input as a *create prompt* rather than a search term.
const CREATE_INTENT_RE =
  /^\s*(schreib|erstell|entwirf|entwerfe|verfass|formulier|generier|mach|plan|bau|leg\s|entwickel|gestalt|konzipier|drafte?)/i;

// Openers that mark an input as a question *to the assistant* — the one thing
// this field cannot do. Kept deliberately narrow: a false positive interrupts a
// legitimate create, so only unambiguous conversation starters count.
//
// Zwei Gruppen, weil `\b` hinter einem Verbstamm dessen Beugung ausschließt:
// `erklär\b` trifft „erklär mir", aber NICHT „erkläre mir" (r→e ist keine
// Wortgrenze). Die Stämme tragen ihre Endungen deshalb selbst — begrenzt auf die
// Verbformen, damit das Substantiv („Erklärung Wärmepumpe") ein Suchbegriff bleibt.
const CHAT_INTENT_RE =
  /^\s*(?:(?:wie|was|warum|wieso|weshalb|wer|wann|wo|wohin|woher|wozu|womit|welche[rsnm]?|gibt es|stimmt es|kannst du|könntest du|koenntest du|hast du|weißt du|weisst du|hilf mir|sag mir|beantworte)\b|(?:erklär|erklaer|erzähl|erzaehl)(?:e|st)?\b)/i;

/** Below this a question mark is more likely a typo than a question. */
const MIN_CHAT_WORDS = 3;

/**
 * Does this input read as a question for the chat rather than something this
 * field can do (find a document or tool)? Offers the chat as a hit instead.
 *
 * A create prompt may well *contain* a question ("… Frage: wie steht die
 * Fraktion dazu?") — the opening decides, so `CREATE_INTENT_RE` wins.
 */
export function detectChatIntent(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (CREATE_INTENT_RE.test(trimmed)) return false;
  if (trimmed.split(/\s+/).length < MIN_CHAT_WORDS) return false;
  return CHAT_INTENT_RE.test(trimmed) || trimmed.endsWith('?');
}
