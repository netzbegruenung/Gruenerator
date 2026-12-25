/**
 * Musterdaten für Groalas Tagesbriefing — NUR lokal (`NODE_ENV=development`),
 * NUR für den Dev-Bypass-Nutzer.
 *
 * Jede angelegte Zeile trägt eine feste Id aus dem Block `9a0a1a00-…` (das
 * Lagebild den Marker `#seed-dev-groala` in seinen Links); `--reset` löscht
 * genau diese. Am Profil des Dev-Nutzers werden Vorname, Sprache, Rolle,
 * KI-Einwilligung, `is_admin` (Friends sind noch für Admins) und der alte
 * Briefing-Schalter gesetzt und NICHT zurückgesetzt.
 *
 *   cd apps/api
 *   npx tsx --conditions=development scripts/seed-dev-groala.ts --scenario=full --name=Moritz
 *   npx tsx --conditions=development scripts/seed-dev-groala.ts --scenario=at --on
 *   npx tsx --conditions=development scripts/seed-dev-groala.ts --reset
 *
 * Szenarien: full | few | empty | at. `--on` schaltet das Briefing ein (sonst
 * bietet Groala es an); das wirkt nur, solange es für Groala noch keine Zeile in
 * `friend_prefs` gibt. Groalas Chat, Einstellungen und Läufe fasst das Skript
 * nicht an — „Jetzt nachsehen“ schreibt für heute neu.
 *
 * Termine fehlen: sie kommen nur aus verbundenen Kalendern beim Anbieter.
 * Lage und Partei-Neuigkeiten stammen auch aus dem, was lokal schon da ist —
 * `empty` räumt das nicht weg.
 */
import 'dotenv/config';

import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import * as Y from 'yjs';

import { getPostgresInstance } from '../database/services/PostgresService.js';
import { getLagebild, saveLagebild } from '../services/briefing/lagebild.js';
import { berlinDay, shiftDay } from '../services/briefing/time.js';
import { deleteCachedKey } from '../utils/redis/jsonCache.js';

import type { Lagebild } from '../services/briefing/types.js';

const gzipAsync = promisify(gzip);

const DEV_USER = '00000000-0000-4000-a000-000000000001';
const seedId = (n: number): string => `9a0a1a00-0000-4000-a000-${String(n).padStart(12, '0')}`;

const OTHER_USER = seedId(1);
const BOARD = seedId(10);
const GROUP = seedId(20);
const POST = seedId(30);
const DOCS = [seedId(40), seedId(41)];
const CHATS = [seedId(50), seedId(51), seedId(52)];
const MARKER = '#seed-dev-groala';

const SCENARIOS = ['full', 'few', 'empty', 'at'] as const;
type Scenario = (typeof SCENARIOS)[number];

function arg(name: string): string | null {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return null;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
}

function guard(): void {
  if (process.env.NODE_ENV !== 'development')
    throw new Error(`Refusing to seed: NODE_ENV=${process.env.NODE_ENV ?? '(unset)'}`);
  const host = process.env.POSTGRES_HOST ?? 'localhost';
  if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(host))
    throw new Error(`Refusing to seed: POSTGRES_HOST=${host} is not local`);
}

const db = () => getPostgresInstance();

const ownerPermissions = () =>
  JSON.stringify({ [DEV_USER]: { level: 'owner', granted_at: new Date().toISOString() } });

async function reset(): Promise<void> {
  await db().query(`DELETE FROM chat_threads WHERE user_id = $1 AND id = ANY($2::uuid[])`, [
    DEV_USER,
    CHATS,
  ]);
  const documents = [BOARD, ...DOCS];
  await db().query(`DELETE FROM yjs_document_updates WHERE document_id = ANY($1::uuid[])`, [
    documents,
  ]);
  await db().query(
    `DELETE FROM collaborative_documents WHERE created_by = $1 AND id = ANY($2::uuid[])`,
    [DEV_USER, documents]
  );
  // Mitgliedschaften, Beitrag und Freigabe gehen per Kaskade mit.
  await db().query(`DELETE FROM groups WHERE id = $1`, [GROUP]);
  await db().query(`DELETE FROM profiles WHERE id = $1`, [OTHER_USER]);
  await db().query(`DELETE FROM monitor_lagebilder WHERE payload::text LIKE $1`, [`%${MARKER}%`]);
  for (const locale of ['de', 'at'] as const) {
    const current = await getLagebild(locale);
    if (current?.items.some((item) => item.url.endsWith(MARKER)))
      await deleteCachedKey(`briefing:lagebild:v1:${locale}`);
  }
}

async function seedProfile(at: boolean, name: string | null, on: boolean): Promise<void> {
  await db().query(
    `INSERT INTO profiles (id, email, display_name) VALUES ($1, 'dev@localhost', 'Development User')
     ON CONFLICT (id) DO NOTHING`,
    [DEV_USER]
  );
  const roles = at
    ? [{ ebene: 'land', rolle: 'Mitarbeiter*in Landesorganisation', bundesland: 'Wien' }]
    : [{ ebene: 'land', rolle: 'Mitarbeiter*in Landesgeschäftsstelle', bundesland: 'Bayern' }];
  await db().query(
    `UPDATE profiles SET
       first_name = COALESCE($2, first_name),
       locale = $3,
       is_admin = true,
       proactive_briefing_enabled = $4,
       ai_consent_at = COALESCE(ai_consent_at, NOW()),
       user_defaults = jsonb_set(COALESCE(user_defaults, '{}'::jsonb), '{profile}',
         COALESCE(user_defaults->'profile', '{}'::jsonb) || jsonb_build_object('roles', $5::jsonb))
     WHERE id = $1`,
    [DEV_USER, name, at ? 'de-AT' : 'de-DE', on, JSON.stringify(roles)]
  );
}

const STATUS_OPTIONS = [
  { id: 'status-todo', name: 'Zu erledigen', color: '#8da4bf' },
  { id: 'status-in-progress', name: 'In Arbeit', color: '#c4b08b' },
  { id: 'status-done', name: 'Erledigt', color: '#7c9885', isDone: true },
];
const FIELD_LIST = [
  ['field-title', 'Titel', 'text', {}],
  ['field-status', 'Status', 'singleSelect', { options: STATUS_OPTIONS }],
  ['field-description', 'Beschreibung', 'text', {}],
  ['field-due-date', 'Fällig', 'date', {}],
  ['field-labels', 'Labels', 'multiSelect', { options: [] }],
  ['field-assignee', 'Zuständig', 'text', {}],
  ['field-linked-docs', 'Dokumente', 'text', {}],
] as const;

type Card = [title: string, status: string, due: string, assignee: string];

function cardsFor(scenario: Scenario, today: string): Card[] {
  const me = JSON.stringify([{ id: DEV_USER, name: 'Ich', avatarRobotId: 1 }]);
  const other = JSON.stringify([{ id: OTHER_USER, name: 'Kim Kollegin', avatarRobotId: 2 }]);
  const due: Card = ['Antrag Kitaplätze finalisieren', 'status-todo', today, me];
  if (scenario === 'few') return [due];
  return [
    ['Pressemitteilung Radentscheid', 'status-in-progress', shiftDay(today, -3), me],
    due,
    // Ohne Zuständige, mit Datum, auf dem eigenen Board: zählt mit.
    ['Infostand anmelden', 'status-todo', shiftDay(today, 1), ''],
    // Lange überfällig: Groala fragt, ob die Karte noch gilt.
    ['Website-Impressum prüfen', 'status-todo', shiftDay(today, -60), me],
    ['Flyer drucken lassen', 'status-done', shiftDay(today, -1), me],
    ['Saal für Mitgliederversammlung buchen', 'status-todo', shiftDay(today, 1), other],
  ];
}

async function seedBoard(cards: Card[]): Promise<void> {
  await db().query(
    `INSERT INTO collaborative_documents
       (id, title, created_by, last_edited_by, document_subtype, permissions, is_public)
     VALUES ($1, 'Wahlkampf KV', $2, $2, 'boards', $3, false)`,
    [BOARD, DEV_USER, ownerPermissions()]
  );
  const doc = new Y.Doc();
  doc.transact(() => {
    const fields = doc.getArray('fields');
    FIELD_LIST.forEach(([id, name, type, typeOptions], order) =>
      fields.push([{ id, name, type, typeOptions, order }])
    );
    const rows = doc.getArray('rows');
    cards.forEach(([title, status, due, assignee], i) =>
      rows.push([
        {
          id: `row-muster-${i}`,
          cells: {
            'field-title': title,
            'field-status': status,
            'field-description': '',
            'field-due-date': due,
            'field-labels': [],
            'field-assignee': assignee,
            'field-linked-docs': '[]',
          },
          createdBy: DEV_USER,
          createdAt: new Date().toISOString(),
        },
      ])
    );
    doc.getArray('views').push([
      {
        id: 'view-kanban-default',
        name: 'Kanban',
        layout: 'kanban',
        groupByFieldId: 'field-status',
        filters: [],
        sorts: [],
        fieldSettings: FIELD_LIST.map(([fieldId]) => ({ fieldId, visible: true })),
      },
    ]);
  });
  await db().query(`INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, $2)`, [
    BOARD,
    await gzipAsync(Buffer.from(Y.encodeStateAsUpdate(doc))),
  ]);
  doc.destroy();
}

async function seedProjectPost(): Promise<void> {
  await db().query(
    `INSERT INTO profiles (id, email, display_name) VALUES ($1, 'kim.groala@localhost', 'Kim Kollegin')`,
    [OTHER_USER]
  );
  await db().query(
    `INSERT INTO groups (id, name, created_by, slug_suffix, group_type)
     VALUES ($1, 'Kommunalwahl', $2, 'sdgrla', 'standard')`,
    [GROUP, OTHER_USER]
  );
  await db().query(
    `INSERT INTO group_memberships (group_id, user_id, role)
     VALUES ($1, $2, 'admin'), ($1, $3, 'member')`,
    [GROUP, OTHER_USER, DEV_USER]
  );
  await db().query(
    `INSERT INTO group_posts (id, group_id, author_id, body)
     VALUES ($1, $2, $3, 'Der Plakatplan steht, schaut bitte bis Freitag drüber.')`,
    [POST, GROUP, OTHER_USER]
  );
  await db().query(
    `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
     VALUES ('group_post', $1, $2, $3)`,
    [POST, GROUP, OTHER_USER]
  );
}

async function seedChat(index: number, title: string, daysAgo: number): Promise<void> {
  const threadId = CHATS[index]!;
  await db().query(
    `INSERT INTO chat_threads (id, user_id, agent_id, title, thread_type, slug_suffix, updated_at)
     VALUES ($1, $2, 'gruenerator-universal', $3, 'chat', $4, NOW() - make_interval(days => $5))`,
    [threadId, DEV_USER, title, `sdgrc${index}`, daysAgo]
  );
  await db().query(
    `INSERT INTO chat_messages (thread_id, role, content, user_id)
     VALUES ($1, 'user', $2, $3), ($1, 'assistant', $4, NULL)`,
    [threadId, `Hilf mir bei: ${title}`, DEV_USER, `Gerne, hier ist ein Entwurf zu „${title}“.`]
  );
}

async function seedDoc(index: number, title: string, subtype: string): Promise<void> {
  await db().query(
    `INSERT INTO collaborative_documents
       (id, title, created_by, last_edited_by, document_subtype, permissions, is_public)
     VALUES ($1, $2, $3, $3, $4, $5, false)`,
    [DOCS[index], title, DEV_USER, subtype, ownerPermissions()]
  );
}

function fixtureLagebild(locale: 'de' | 'at'): Lagebild {
  const at = locale === 'at';
  const item = (
    kind: 'partei' | 'welt',
    topic: string | null,
    text: string,
    url: string,
    source: string
  ) => ({ kind, topic, text, url: `${url}${MARKER}`, source });
  return {
    locale,
    generatedAt: new Date().toISOString(),
    items: [
      item(
        'partei',
        null,
        at
          ? 'Die Grünen fordern im Nationalrat einen Klimabonus für Pendler*innen.'
          : 'Die Grünen legen im Bundestag ein Papier zur Mietpreisbremse vor.',
        at ? 'https://www.derstandard.at/' : 'https://www.sueddeutsche.de/',
        at ? 'Der Standard' : 'SZ'
      ),
      item(
        'welt',
        'klima',
        'Auf dem Klimagipfel ringen die Staaten um neue Finanzzusagen.',
        at ? 'https://orf.at/' : 'https://www.tagesschau.de/',
        at ? 'ORF' : 'tagesschau'
      ),
    ],
  };
}

async function main(): Promise<void> {
  guard();
  await db().init();
  if (arg('reset') !== null) {
    await reset();
    console.log('reset: Musterdaten für Groala entfernt');
    return;
  }
  const scenario = (arg('scenario') ?? 'full') as Scenario;
  if (!SCENARIOS.includes(scenario)) throw new Error(`Unknown scenario ${scenario}`);
  const at = scenario === 'at';
  const today = berlinDay(new Date());
  const on = arg('on') !== null;

  await reset();
  await seedProfile(at, arg('name') || null, on);

  if (scenario !== 'empty') {
    const cards = cardsFor(scenario, today);
    await seedBoard(cards);
    console.log(`board: ${cards.length} Karte(n) → /boards/${BOARD}`);
  }
  if (scenario === 'few') await seedChat(0, 'Kurze Frage zum Mietrecht', 3);
  if (scenario === 'full' || scenario === 'at') {
    await seedProjectPost();
    await seedChat(0, 'Antrag Kitaplätze', 1);
    await seedChat(1, 'Pressemitteilung Radentscheid', 2);
    await seedChat(2, 'Instagram-Post Klimageld', 4);
    await seedDoc(0, 'Rede Haushaltsdebatte', 'docs');
    await seedDoc(1, 'Positionspapier Wärmewende', 'antrag');
    const locale = at ? 'at' : 'de';
    if (await getLagebild(locale)) {
      console.log('lagebild: vorhandenes frisches Lagebild bleibt');
    } else {
      await saveLagebild(fixtureLagebild(locale));
      console.log('lagebild: Fixture geschrieben');
    }
  }
  console.log(
    `scenario ${scenario} bereit, Briefing ${on ? 'eingeschaltet' : 'aus'} — Groala öffnen oder „Jetzt nachsehen“`
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
