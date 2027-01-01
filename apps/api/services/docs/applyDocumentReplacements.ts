/**
 * The one write path for planned document replacements. Separate from
 * `docTextEditService` so callers (and tests) that replace its read/write
 * functions see them used here too.
 */
import {
  applyReplacements,
  readDocumentMarkdown,
  writeDocumentMarkdown,
  type TextReplacement,
} from './docTextEditService.js';

export type ApplyDocumentReplacementsResult =
  { ok: true; appliedPassages: string[] } | { ok: false; error: string; stale?: boolean };

/**
 * The confirmed tool call and the
 * confirm card both end here, so what the person saw is what gets written.
 * `appliedPassages` are the new texts, for highlighting them in the editor.
 */
export async function applyDocumentReplacements(
  docId: string,
  userId: string,
  replacements: readonly TextReplacement[]
): Promise<ApplyDocumentReplacementsResult> {
  const current = await readDocumentMarkdown(docId);
  const applied = applyReplacements(current, replacements);
  // The document changed since the card was shown: a stale plan, not a write failure.
  if (!applied.ok) return { ok: false, error: applied.error, stale: true };
  try {
    await writeDocumentMarkdown(docId, applied.text, userId);
  } catch {
    return {
      ok: false,
      error:
        'Die Änderung konnte nicht ins Dokument geschrieben werden. Versuch es bitte gleich noch einmal.',
    };
  }
  return { ok: true, appliedPassages: replacements.map((r) => r.neu).filter((n) => n.trim()) };
}
