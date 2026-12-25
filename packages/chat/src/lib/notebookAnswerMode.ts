/**
 * The notebook composer's modes on a start page (web and mobile). Client-only,
 * never sent: every question goes to the same chat pipeline on the server.
 * - `auto` ("Magic Search"): keywords list the matching sources, a question
 *   or an instruction starts the chat (`detectMagicIntent`).
 * - `manuell`: lists matching sources and never asks the model.
 *
 * The ids are persisted (F1). A stored `chat` or `praezision` from the former
 * answer-mode picker falls back to the default via `notebookComposerModeDef`.
 */
export type NotebookComposerMode = 'auto' | 'manuell';

export interface NotebookComposerModeDef {
  mode: NotebookComposerMode;
  /** User-facing label. Web and mobile never relabel independently. */
  label: string;
  /** Narrow-screen label, where the full one squeezes the composer's input. */
  shortLabel?: string;
  description: string;
  /** Shown as the recommended choice in the picker. */
  recommended?: boolean;
}

/** The mode a notebook start page starts on. */
export const DEFAULT_NOTEBOOK_COMPOSER_MODE: NotebookComposerMode = 'auto';

export const NOTEBOOK_COMPOSER_MODES: NotebookComposerModeDef[] = [
  {
    mode: 'auto',
    label: 'Magic Search',
    shortLabel: 'Magic',
    description: 'Passt sich deiner Eingabe an',
    recommended: true,
  },
  {
    mode: 'manuell',
    label: 'Manuell',
    description: 'Durchsucht die Quellen, ohne KI',
  },
];

/** Tolerant: the choice is persisted, so an id this build no longer knows can
 *  come back from storage. */
export function notebookComposerModeDef(mode?: string | null): NotebookComposerModeDef {
  return (
    NOTEBOOK_COMPOSER_MODES.find((m) => m.mode === mode) ??
    NOTEBOOK_COMPOSER_MODES.find((m) => m.mode === DEFAULT_NOTEBOOK_COMPOSER_MODE)!
  );
}

/** What Magic Search makes of the typed text on the start page: list the
 *  matching sources, or start the chat. */
export type MagicIntent = 'suche' | 'chat';

// Word bounds by hand: `\b` knows no umlauts, so „können“ would never match.
const QUESTION_OPENER =
  /^(?:was|wer|wem|wen|wie|wo|woher|wohin|wann|warum|wieso|weshalb|welche\p{L}*|gibt\s+es|ist|sind|hat|haben|kann|können|soll(?:st|te|test|ten|en|t)?)(?![\p{L}\d])/iu;
// Verb forms only, so nouns typed as keywords („Erklärung“, „Vergleichsmiete“,
// „Liste Kitas“, „Schreiben Ministerium“) stay a search. Anywhere in the text a
// verb counts only lowercase; capitalised it counts only as the opening
// imperative („Erkläre …“), where a noun would not end in -e.
const INSTRUCTION_VERB =
  /(?:^|[^\p{L}\d])(?:erklär(?:e|en|t)?|fasse|vergleich(?:e|en)?|schreib(?:e|en|t)?|liste|nenn(?:e|en|t)?|zeig(?:e|en|t)?|analysier(?:e|en|t)?|bitte)(?![\p{L}\d])/u;
const OPENING_IMPERATIVE =
  /^(?:Erkläre|Fasse|Vergleiche|Schreibe|Nenne|Zeige|Analysiere|Bitte)(?![\p{L}\d])/u;

/** Keywords and filter phrases („Hitzeschutz, Dokumente seit 30 Tagen“) are a
 *  search; a question or an instruction is a chat. Unlike the server's
 *  `searchDepth` openers, „seit“/„bis“/„in“ start a filter here, not a question. */
export function detectMagicIntent(text: string): MagicIntent {
  const trimmed = text.replace(/^[\s\p{P}]+/u, '');
  if (trimmed.includes('?')) return 'chat';
  if (QUESTION_OPENER.test(trimmed)) return 'chat';
  if (OPENING_IMPERATIVE.test(trimmed) || INSTRUCTION_VERB.test(trimmed)) return 'chat';
  return 'suche';
}

/** What submitting on a start page does: list the sources (`manuell`, or
 *  Magic Search that recognised keywords), or start the notebook chat. */
export function composerSubmitAction(mode: NotebookComposerMode, text: string): 'search' | 'chat' {
  if (mode === 'manuell') return 'search';
  if (mode === 'auto' && detectMagicIntent(text) === 'suche') return 'search';
  return 'chat';
}
