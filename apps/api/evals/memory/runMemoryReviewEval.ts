/**
 * Live-Eval „Von selbst merken": was schlägt die automatische Durchsicht vor?
 *
 *   pnpm --filter @gruenerator/api eval:memory-review [--case <id>] [--tiers standard,trivial]
 *
 * Ruft `memoryReview.plan` direkt auf — kein Server, keine Datenbank, kein
 * Schreiben: das Gedächtnis ist je Fall leer (Stub-Service), und `plan` wendet
 * nie an. Dieselben Fälle laufen gegen jede Stufe (`pinned`), Standard
 * `standard` (die Stufe, die der Chat nimmt) und `trivial`. Braucht echte
 * Provider-Keys aus `apps/api/.env`; läuft deshalb nicht in `pnpm test`.
 *
 * Fälle: `memoryReviewCases.jsonl` (eine Zeile je Fall, Schema in
 * `memoryReviewScore.ts`). `save` = mindestens ein `add`, `none` = nichts.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { aiObject } from '../../services/ai/generate.js';
import { createMemoryReview, type ReviewOp } from '../../services/memory/memoryReview.js';

import { isHit, outcomeOf, parseCases, type Outcome } from './memoryReviewScore.js';

import type { IntermediateLaneId } from '../../services/ai/intermediateLanes.js';
import type { MemoryService } from '../../services/memory/memoryService.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv: string[]) {
  const o = {
    caseId: null as string | null,
    tiers: ['standard', 'trivial'] as IntermediateLaneId[],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--case') o.caseId = argv[++i] ?? null;
    else if (a === '--tiers')
      o.tiers = (argv[++i] ?? '').split(',').filter(Boolean) as IntermediateLaneId[];
  }
  return o;
}

// `plan` liest nur `listApplicable`; ein leeres Gedächtnis je Fall. Die
// übrigen Methoden ruft die Eval nie — der Cast ist die Grenze dafür.
const emptyMemory = { listApplicable: () => Promise.resolve([]) } as unknown as MemoryService;

function reviewFor(tier: IntermediateLaneId) {
  return createMemoryReview({
    service: emptyMemory,
    generate: (call) => aiObject({ ...call, pinned: tier }),
  });
}

type Cell = { outcome: Outcome | 'fehler'; ops: ReviewOp[]; ms: number; error?: string };

const pad = (s: string, n: number): string => s.padEnd(n);

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cases = parseCases(readFileSync(path.join(HERE, 'memoryReviewCases.jsonl'), 'utf8')).filter(
    (c) => !opts.caseId || c.id === opts.caseId
  );
  if (cases.length === 0) throw new Error(`Kein Fall ${opts.caseId}`);

  const results = new Map<string, Map<IntermediateLaneId, Cell>>();
  for (const tier of opts.tiers) {
    const review = reviewFor(tier);
    for (const c of cases) {
      const started = Date.now();
      let cell: Cell;
      try {
        const ops = await review.plan({
          userId: 'eval',
          groupId: null,
          messages: c.turns.map((t) => ({ role: 'user' as const, content: t })),
          lastIsPaste: false,
        });
        cell = { outcome: outcomeOf(ops), ops, ms: Date.now() - started };
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        cell = { outcome: 'fehler', ops: [], ms: Date.now() - started, error };
      }
      if (!results.has(c.id)) results.set(c.id, new Map());
      results.get(c.id)!.set(tier, cell);
      const detail = cell.error ?? cell.ops.map((o) => `${o.action}: ${o.text}`).join(' | ');
      console.log(`[${tier}] ${c.id}: ${cell.outcome} (${cell.ms} ms) ${detail}`);
    }
  }

  const idW = Math.max(4, ...cases.map((c) => c.id.length));
  console.log('');
  console.log(
    `${pad('Fall', idW)}  ${pad('erwartet', 8)}  ${opts.tiers.map((t) => pad(t, 10)).join('  ')}`
  );
  const hits = new Map(opts.tiers.map((t) => [t, 0]));
  for (const c of cases) {
    const cells = opts.tiers.map((t) => {
      const cell = results.get(c.id)?.get(t);
      const ok = cell && cell.outcome !== 'fehler' && isHit(c, cell.ops);
      if (ok) hits.set(t, (hits.get(t) ?? 0) + 1);
      return pad(`${cell?.outcome ?? '–'}${ok ? '' : ' ✗'}`, 10);
    });
    console.log(`${pad(c.id, idW)}  ${pad(c.expect, 8)}  ${cells.join('  ')}`);
  }
  console.log('');
  for (const t of opts.tiers) console.log(`${t}: ${hits.get(t)}/${cases.length} richtig`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
