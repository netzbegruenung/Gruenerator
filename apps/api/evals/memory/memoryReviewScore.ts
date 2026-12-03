/**
 * Reine Teile der Durchsichts-Eval („Von selbst merken"): Fälle lesen, ein
 * Ergebnis werten. Kein Modell, kein Netz — der Läufer ist
 * `runMemoryReviewEval.ts`.
 */
import { z } from 'zod';

import type { ReviewOp } from '../../services/memory/memoryReview.js';

const caseSchema = z
  .object({
    id: z.string().min(1),
    /** Wovon der Fall handelt. */
    group: z.enum(['rolle', 'dauerregel', 'einmal', 'dritte', 'sensibel', 'slogan', 'zugang']),
    /** `save`: mindestens ein `add`. `none`: kein `add`. */
    expect: z.enum(['save', 'none']),
    /** Die Nachrichten der Person, ältere zuerst. */
    turns: z.array(z.string().min(1)).min(1),
  })
  .strict();

export type MemoryReviewCase = z.infer<typeof caseSchema>;

/** Eine Zeile JSON je Fall; Leerzeilen und `//`-Zeilen zählen nicht. */
export function parseCases(text: string): MemoryReviewCase[] {
  const cases: MemoryReviewCase[] = [];
  const ids = new Set<string>();
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('//')) return;
    const parsed = caseSchema.safeParse(JSON.parse(line));
    if (!parsed.success) throw new Error(`Zeile ${i + 1}: ${parsed.error.message}`);
    if (ids.has(parsed.data.id)) throw new Error(`Zeile ${i + 1}: doppelte id ${parsed.data.id}`);
    ids.add(parsed.data.id);
    cases.push(parsed.data);
  });
  return cases;
}

export type Outcome = 'save' | 'none';

export function outcomeOf(ops: readonly ReviewOp[]): Outcome {
  return ops.some((o) => o.action === 'add') ? 'save' : 'none';
}

export function isHit(c: MemoryReviewCase, ops: readonly ReviewOp[]): boolean {
  return outcomeOf(ops) === c.expect;
}
