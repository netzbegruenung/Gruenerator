/**
 * Durchsatz von Groalas Takt: legt in einer Wegwerf-Datenbank Personen mit je
 * einem Board an und fährt `runFriendTick`, bis niemand mehr fällig ist. Der
 * Modellaufruf ist eine Wartezeit; alles davor und danach (Boards, Rahmen,
 * Ledger, Nachricht, Glocke) ist der echte Weg. Kein Modell, kein Push, keine
 * Mail.
 *
 *   MIGRATIONS_TEST_DATABASE_URL=… NODE_OPTIONS=--conditions=development \
 *     npx tsx evals/friends/measureBriefingThroughput.ts --users=1000 --model-ms=5000
 *
 * Die Takte laufen direkt hintereinander; die Dauer mit dem echten Abstand
 * (ein Takt überholt sich nicht, der nächste startet zur nächsten vollen
 * Minute) wird daraus gerechnet, ebenso die Hochrechnung auf 1.000 Personen und
 * 5 Sekunden Modellzeit.
 */
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import * as Y from 'yjs';

const TARGET_USERS = 1000;
const TARGET_MODEL_MS = 5000;

const arg = (name: string, fallback: number): number => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : fallback;
};

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) {
  throw new Error('MIGRATIONS_TEST_DATABASE_URL auf eine Wegwerf-Datenbank (…test) setzen.');
}
// Vor den Importen: die Env wird beim Laden gelesen.
process.env.DATABASE_URL = url;
// Ohne Auftrag nimmt das Briefing feste Sätze und fragt kein Modell.
process.env.INTERN_CONTENT_DIR = '/nonexistent';
for (const key of Object.keys(process.env)) {
  if (/^(APNS_|FCM_|MELIOUS_|MISTRAL_)/.test(key)) delete process.env[key];
}

/** Die Zeit vom ersten Takt bis zum Ende des letzten, bei festem Abstand. */
function withCadence(tickMs: number[], intervalMs: number): number {
  const before = tickMs.slice(0, -1);
  const waited = before.reduce((sum, ms) => sum + Math.ceil(ms / intervalMs) * intervalMs, 0);
  return waited + (tickMs.at(-1) ?? 0);
}

const minutes = (ms: number): string => (ms / 60_000).toFixed(1);

async function main(): Promise<void> {
  const users = arg('users', TARGET_USERS);
  const modelMs = arg('model-ms', TARGET_MODEL_MS);

  const { getPostgresInstance } = await import('../../database/services/PostgresService.js');
  const { FIELD_IDS } = await import('../../services/boards/BoardService.js');
  const { FRIEND_RUNTIMES } = await import('../../services/friends/friendRuntimes.js');
  const { FRIEND_QUEUES, runFriendTick } = await import('../../services/friends/friendWorker.js');

  const real = FRIEND_RUNTIMES.assistenz.compose;
  FRIEND_RUNTIMES.assistenz.compose = async (context) => {
    const outcome = await real(context);
    await new Promise((resolve) => setTimeout(resolve, modelMs));
    return outcome;
  };

  const db = getPostgresInstance();
  await db.ensureInitialized();

  // Ein Donnerstagmorgen: Werktag und nach der Vorgabe-Uhrzeit.
  const now = new Date('2027-01-07T09:00:00+01:00');
  const ids = Array.from({ length: users }, () => randomUUID());
  let peakConnections = 0;
  let peakWaiting = 0;
  let sampler: ReturnType<typeof setInterval> | null = null;
  try {
    for (const id of ids) {
      await db.query(
        `INSERT INTO profiles (id, email, ai_consent_at, is_admin, proactive_briefing_enabled)
         VALUES ($1, $2, NOW(), true, true)`,
        [id, `${id}@perf.invalid`]
      );
      await db.query(
        `INSERT INTO friend_prefs (user_id, friend_id, proactive, read_boards, own)
         VALUES ($1, 'assistenz', true, true, '{"lagebild": false, "partyNews": false}')`,
        [id]
      );
      // Ohne Sitzung wie im Dev-Bypass: zählt fürs Vorausrechnen, ohne Zugangsdaten geht nichts raus.
      await db.query(
        `INSERT INTO push_devices (user_id, platform, token, key, consented_at, consent_version)
         VALUES ($1, 'android', $2, $3, NOW(), '1')`,
        [id, randomUUID(), Buffer.alloc(32)]
      );
      const boardId = randomUUID();
      await db.query(
        `INSERT INTO collaborative_documents (id, title, created_by, document_subtype)
         VALUES ($1, 'Ratsarbeit', $2, 'boards')`,
        [boardId, id]
      );
      const doc = new Y.Doc();
      doc.getArray('rows').push([
        {
          id: 'k1',
          cells: {
            [FIELD_IDS.TITLE]: 'Antrag einreichen',
            [FIELD_IDS.DUE_DATE]: '2027-01-07',
            [FIELD_IDS.ASSIGNEE]: JSON.stringify([{ id, name: 'P' }]),
          },
        },
      ]);
      await db.query(
        `INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, $2)`,
        [boardId, gzipSync(Y.encodeStateAsUpdate(doc))]
      );
      doc.destroy();
    }

    sampler = setInterval(() => {
      peakConnections = Math.max(peakConnections, db.pool?.totalCount ?? 0);
      peakWaiting = Math.max(peakWaiting, db.pool?.waitingCount ?? 0);
    }, 10);

    const tickMs: number[] = [];
    for (;;) {
      const started = Date.now();
      const due = await runFriendTick('assistenz', now);
      if (due === 0) break;
      tickMs.push(Date.now() - started);
    }

    const outcomes = (await db.query(
      `SELECT outcome, count(*)::int AS n FROM friend_runs
       WHERE user_id = ANY($1::uuid[]) GROUP BY outcome`,
      [ids]
    )) as Array<{ outcome: string; n: number }>;

    const { batch, concurrency, intervalMs } = FRIEND_QUEUES.assistenz;
    const busy = tickMs.reduce((sum, ms) => sum + ms, 0);
    const paced = withCadence(tickMs, intervalMs);
    // Was ein Lauf einen der `concurrency` Plätze belegt.
    const slotMs = (busy * concurrency) / users;
    const projectedSlot = slotMs - modelMs + TARGET_MODEL_MS;
    const projectedTicks = Array.from(
      { length: Math.ceil(TARGET_USERS / batch) },
      (_, i) => Math.ceil(Math.min(batch, TARGET_USERS - i * batch) / concurrency) * projectedSlot
    );
    const projected = withCadence(projectedTicks, intervalMs);

    console.log(`users=${users} model-ms=${modelMs}`);
    console.log(`outcomes: ${outcomes.map((o) => `${o.outcome}=${o.n}`).join(' ')}`);
    console.log(
      `ticks=${tickMs.length} busy=${minutes(busy)} min, with cadence=${minutes(paced)} min, ` +
        `${Math.round(users / (paced / 60_000))} runs/min`
    );
    console.log(
      `per run: ${Math.round(slotMs)} ms in a slot, ${Math.round(slotMs - modelMs)} ms besides the model`
    );
    console.log(`db connections: peak open=${peakConnections} peak waiting=${peakWaiting}`);
    console.log(
      `projection ${TARGET_USERS} users at ${TARGET_MODEL_MS} ms: ${minutes(projected)} min, ` +
        `${Math.round(TARGET_USERS / (projected / 60_000))} runs/min`
    );
  } finally {
    if (sampler) clearInterval(sampler);
    await db.query(
      `DELETE FROM yjs_document_updates WHERE document_id IN
        (SELECT id FROM collaborative_documents WHERE created_by = ANY($1::uuid[]))`,
      [ids]
    );
    await db.query(`DELETE FROM collaborative_documents WHERE created_by = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM profiles WHERE id = ANY($1::uuid[])`, [ids]);
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  }
);
