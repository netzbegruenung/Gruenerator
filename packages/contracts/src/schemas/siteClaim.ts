import { z } from 'zod';

/** A hero claim reads as one line on the photo: „Für ein Berlin, das zusammenhält“. */
export const SITE_CLAIM_MAX = 90;

const claimTextNodeSchema = z
  .object({
    type: z.literal('text'),
    text: z.string(),
    marks: z
      .array(z.object({ type: z.literal('highlight') }).strict())
      .max(1)
      .optional(),
  })
  .strict();

/**
 * The hero claim: one paragraph of text, where a word or phrase can carry the single mark
 * `highlight` (shown in the accent colour). Mirrors `siteClaimExtensions` in
 * `@gruenerator/contracts/sites-richtext`. Body rich text never takes this mark.
 */
const claimShapeSchema = z
  .object({
    type: z.literal('doc'),
    content: z
      .array(
        z
          .object({
            type: z.literal('paragraph'),
            content: z.array(claimTextNodeSchema).optional(),
          })
          .strict()
      )
      .length(1),
  })
  .strict();

export const siteClaimSchema = claimShapeSchema.superRefine((claim, ctx) => {
  if (claimText(claim).length > SITE_CLAIM_MAX) {
    ctx.addIssue({ code: 'custom', message: `Höchstens ${SITE_CLAIM_MAX} Zeichen` });
  }
});
export type SiteClaim = z.infer<typeof siteClaimSchema>;

export type ClaimRun = { text: string; highlight: boolean };

/** The claim as runs of plain and highlighted text, neighbours of the same kind merged. */
export function claimRuns(claim: SiteClaim | undefined): ClaimRun[] {
  const runs: ClaimRun[] = [];
  for (const node of claim?.content[0]?.content ?? []) {
    const highlight = (node.marks?.length ?? 0) > 0;
    const last = runs.at(-1);
    if (last && last.highlight === highlight) last.text += node.text;
    else runs.push({ text: node.text, highlight });
  }
  return runs;
}

/** The claim as plain text, trimmed; empty when there is none. */
export function claimText(claim: SiteClaim | undefined): string {
  return claimRuns(claim)
    .map((run) => run.text)
    .join('')
    .trim();
}

/**
 * A claim of the claim's shape whose text may run past `SITE_CLAIM_MAX` (two people typing at
 * once can push it there: the editor's limit only stops one person), cut to the limit. Undefined
 * when the value is not a claim or holds no text.
 */
export function clampClaim(value: unknown): SiteClaim | undefined {
  const parsed = claimShapeSchema.safeParse(value);
  if (!parsed.success || claimText(parsed.data) === '') return undefined;
  let budget = SITE_CLAIM_MAX;
  const content = [];
  for (const node of parsed.data.content[0]?.content ?? []) {
    if (budget <= 0) break;
    const text = node.text.slice(0, budget);
    budget -= text.length;
    content.push({ ...node, text });
  }
  return { type: 'doc', content: [{ type: 'paragraph', content }] };
}

/** Cuts text to `max` characters, at the last space when there is one. */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  return (space > 0 ? cut.slice(0, space) : cut.slice(0, max)).trimEnd();
}

/**
 * A claim from plain text as a model writes it: whitespace (line breaks included) collapsed to
 * single spaces, cut to the limit at a word, and the first occurrence of `highlight` marked,
 * matched regardless of case and kept in the claim's own spelling. No claim for empty text, no
 * mark when the word does not occur.
 */
export function claimFromText(text: string, highlight = ''): SiteClaim | undefined {
  const plain = cutAtWord(text.replace(/\s+/g, ' ').trim(), SITE_CLAIM_MAX);
  if (plain === '') return undefined;
  const word = highlight.replace(/\s+/g, ' ').trim();
  const at = word === '' ? -1 : plain.toLocaleLowerCase('de').indexOf(word.toLocaleLowerCase('de'));
  const end = at + word.length;
  const parts =
    at < 0
      ? [{ type: 'text' as const, text: plain }]
      : [
          { type: 'text' as const, text: plain.slice(0, at) },
          {
            type: 'text' as const,
            text: plain.slice(at, end),
            marks: [{ type: 'highlight' as const }],
          },
          { type: 'text' as const, text: plain.slice(end) },
        ].filter((part) => part.text !== '');
  return { type: 'doc', content: [{ type: 'paragraph', content: parts }] };
}
