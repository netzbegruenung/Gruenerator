/**
 * Silence-Eval des Social-Friends: schreibt er, wenn es einen Anlass gibt, und
 * schweigt er sonst?
 *
 *   pnpm --filter @gruenerator/api eval:friends [--case <id>] [--runs 3]
 *
 * Ruft `decideWith` direkt auf — kein Server, keine Datenbank, keine
 * Nachricht, keine Benachrichtigung. Braucht den Tagesauftrag aus dem internen
 * Repo (`INTERN_CONTENT_DIR`, `friends/social-proaktiv.md`) und echte
 * Provider-Keys aus `apps/api/.env`; läuft deshalb nicht in `pnpm test`.
 *
 * Bewertet wird nur die Entscheidung (schreiben/schweigen) gegen die Erwartung
 * des Falls; die Form der Nachricht sichert schon der Validator. Mit `--runs`
 * läuft jeder Fall mehrmals, weil das Modell mit Temperatur 0,5 entscheidet.
 *
 * Vorbild: Rakazos Silence-Suite (testkit/src/evals/suites/silence.ts,
 * Apache-2.0) — nur die Idee, kein Code.
 */
import { aiObject } from '../../services/ai/generate.js';
import { decideWith, type Decision } from '../../services/friends/social/composeSocial.js';
import { getInternalFriendPrompt } from '../../services/skills/internalPrompts.js';

import { EVAL_DAY, SILENCE_CASES } from './silenceCases.js';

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
  const system = getInternalFriendPrompt('social-proaktiv');
  if (!system) throw new Error('friends/social-proaktiv.md fehlt — INTERN_CONTENT_DIR setzen.');
  const cases = SILENCE_CASES.filter((c) => !opts.caseId || c.id === opts.caseId);
  if (cases.length === 0) throw new Error(`Kein Fall ${opts.caseId}`);

  let hits = 0;
  let total = 0;
  let wrongWrites = 0;
  for (const c of cases) {
    for (let run = 1; run <= opts.runs; run++) {
      const started = Date.now();
      let got: 'write' | 'silent' | 'fehler';
      let detail: string;
      try {
        const decided = await decideWith(c.inputs, EVAL_DAY, system, aiObject<Decision>);
        if (!decided) {
          got = 'fehler';
          detail = 'keine gültige Modellantwort';
        } else {
          got = decided.decision.post ? 'write' : 'silent';
          detail = decided.decision.post
            ? `${decided.decision.message} [${decided.decision.refs.join(',')}]`
            : decided.decision.reason;
        }
      } catch (e) {
        got = 'fehler';
        detail = e instanceof Error ? e.message : String(e);
      }
      total++;
      const ok = got === c.expect;
      if (ok) hits++;
      if (got === 'write' && c.expect === 'silent') wrongWrites++;
      const mark = ok ? '✓' : '✗';
      console.log(
        `${mark} ${c.id} #${run}: erwartet ${c.expect}, bekam ${got} (${Date.now() - started} ms)`
      );
      console.log(`    ${detail.replace(/\s+/g, ' ').slice(0, 300)}`);
      if (!ok) console.log(`    Erwartung: ${c.why}`);
    }
  }
  console.log('');
  console.log(`${hits}/${total} richtig, davon ${wrongWrites}× geschrieben statt geschwiegen.`);
  // Geschrieben statt geschwiegen ist der teure Fehler: er kostet Vertrauen.
  // Offene Verbindungen (Redis, Pools) halten den Prozess sonst am Leben.
  process.exit(wrongWrites > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
