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
export const siteClaimSchema = z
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
  .strict()
  .superRefine((claim, ctx) => {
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
