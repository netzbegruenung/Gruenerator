/** Limits of `videoAiKeytermsSchema`; keyterms.vitest.ts holds them against it. */
const MIN_CHARS = 2;
const MAX_CHARS = 40;
const MAX_TERMS = 20;

/** "Namen und Orte" as typed (commas or lines) → what is sent, or a sentence on what to fix. */
export function parseKeyterms(input: string): { terms: string[]; error: string | null } {
  const terms = [
    ...new Set(
      input
        .split(/[,\n]/)
        .map((t) => t.trim())
        .filter(Boolean)
    ),
  ];
  const long = terms.find((t) => t.length > MAX_CHARS);
  const short = terms.find((t) => t.length < MIN_CHARS);
  const error = long
    ? `„${long}“ ist zu lang. Ein Eintrag hat höchstens ${MAX_CHARS} Zeichen; trenne mehrere mit Komma.`
    : short
      ? `„${short}“ ist zu kurz. Ein Eintrag braucht mindestens ${MIN_CHARS} Zeichen.`
      : terms.length > MAX_TERMS
        ? `Das sind ${terms.length} Einträge, möglich sind höchstens ${MAX_TERMS}.`
        : null;
  return { terms, error };
}
