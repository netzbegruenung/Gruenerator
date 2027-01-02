/**
 * Hinweis-Eval von Groala: schreibt er zu einem nützlichen Fund und schweigt er
 * sonst?
 *
 *   pnpm --filter @gruenerator/api eval:friend-hints [--case <id>] [--runs 3]
 *
 * Ruft `writeHints` direkt auf — kein Server, keine Datenbank, keine Nachricht.
 * Braucht den Auftrag aus dem internen Repo (`INTERN_CONTENT_DIR`,
 * `friends/assistenz-hinweise.md`) und echte Provider-Keys aus `apps/api/.env`;
 * läuft deshalb nicht in `pnpm test`.
 *
 * Bestanden heißt: höchstens ein Fehlgriff über alle Läufe. Tatsachen, Zahlen
 * und Form sichert `validateHints`; eine Antwort, die daran scheitert, zählt
 * hier als Fehlgriff. Die Texte werden zum Gegenlesen ausgegeben.
 */
import { writeHints } from '../../services/friends/assistenz/hintLines.js';
import { getInternalFriendPrompt } from '../../services/skills/internalPrompts.js';

import { EVAL_DAY, HINT_CASES } from './hintCases.js';

function parseArgs(argv: string[]) {
  const o = { caseId: null as string | null, runs: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--case') o.caseId = argv[++i] ?? null;
    else if (a === '--runs') o.runs = Math.max(1, Number(argv[++i] ?? 1));
  }
  return o;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!getInternalFriendPrompt('assistenz-hinweise')) {
    throw new Error('friends/assistenz-hinweise.md fehlt — INTERN_CONTENT_DIR setzen.');
  }
  const cases = HINT_CASES.filter((c) => !opts.caseId || c.id === opts.caseId);
  if (cases.length === 0) throw new Error(`Kein Fall ${opts.caseId}`);

  let hits = 0;
  let total = 0;
  for (const c of cases) {
    for (let run = 1; run <= opts.runs; run++) {
      const started = Date.now();
      const verdicts = await writeHints(c.input, EVAL_DAY);
      const ms = Date.now() - started;
      const got = !verdicts ? 'fehler' : verdicts.some((v) => v.text) ? 'write' : 'silent';
      total++;
      const ok = got === c.expect;
      if (ok) hits++;
      console.log(
        `${ok ? '✓' : '✗'} ${c.id} #${run}: erwartet ${c.expect}, bekam ${got} (${ms} ms)`
      );
      for (const v of verdicts ?? []) {
        console.log(`    ${v.find.kind}: ${v.text ?? `(schweigt: ${v.reason})`}`);
      }
      if (!ok) console.log(`    Erwartung: ${c.why}`);
    }
  }
  console.log('');
  console.log(`${hits}/${total} richtig.`);
  // Offene Verbindungen (Redis, Pools) halten den Prozess sonst am Leben.
  process.exit(total - hits > 1 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
