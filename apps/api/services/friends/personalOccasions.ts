/**
 * Anlässe aus den eigenen Inhalten einer Person für den Tageslauf eines
 * Friends: bald fällige Karten, neue Beiträge im verknüpften Projekt, neue
 * Dateien in ausgewählten Ordnern, Termine der nächsten Tage.
 *
 * Gelesen wird nur, was die Person dafür eingeschaltet hat (`friend_prefs`), und
 * nur lesend. Jede Quelle fällt für sich aus. Von Dateien liest der Lauf Namen
 * und Ordner, nicht den Inhalt; den kann der Friend im Chat nachschlagen.
 *
 * `key` ist der Fingerabdruck in `friend_runs.seen`: derselbe Anlass kommt nicht
 * zweimal, eine verschobene Frist oder eine neue Fassung der Datei schon.
 */
import { type FriendPrefs } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';
import { listMyOpenCards } from '../boards/myOpenCards.js';
import { berlinDay, shiftDay } from '../briefing/time.js';
import { readCalendar } from '../connections/calendar.js';
import { ConnectionService } from '../connections/ConnectionService.js';
import { getCloudProvider, listAllCloudRoots } from '../files/index.js';
import { loadProjectTaskBoard } from '../groups/projectTaskBoard.js';

import { cloudRootLabel, FRIEND_CALENDAR_PROVIDERS } from './friendSources.js';

const log = createLogger('friends:personal');

/** Karten mit Frist und Termine: von heute bis so viele Tage voraus. */
export const LOOKAHEAD_DAYS = 3;
/** Neue Dateien und Beiträge: höchstens so alt. Beim ersten Lauf flutet so kein Altbestand. */
export const LOOKBACK_DAYS = 3;
const PER_SOURCE_MAX = 8;
/** Ein einzelner Ordner oder Kalender endet vor seiner Quelle, sonst risse er die übrigen mit. */
const ITEM_TIMEOUT_MS = 12_000;
const TIMEOUT_MS = 20_000;
const TEXT_MAX = 300;
const NAME_MAX = 120;
const FOLDER_DEPTH = 2;

/** Kennbuchstabe im Prompt. `N`, `J` und `A` gehören Posts und Aktionstagen. */
export const OCCASION_TAG = { karte: 'K', beitrag: 'B', datei: 'D', termin: 'T' } as const;
export type OccasionKind = keyof typeof OCCASION_TAG;

export interface PersonalOccasion {
  kind: OccasionKind;
  key: string;
  /** Was das Modell liest. */
  text: string;
  /** Die Belegzeile unter der Nachricht; mit `url` als Link. */
  label: string;
  /** Pfad in der App oder null. Nie ein Freigabe-Link: der ist selbst der Zugang. */
  url: string | null;
}

export interface OccasionQuery {
  userId: string;
  now: Date;
  /** Das verknüpfte Projekt, solange die Person dort aktives Mitglied ist. */
  project: { id: string; name: string } | null;
  prefs: Pick<FriendPrefs, 'readBoards' | 'cloudFolders' | 'readCalendar'>;
}

const clean = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

async function cardOccasions(q: OccasionQuery): Promise<PersonalOccasion[]> {
  const today = berlinDay(q.now);
  const last = shiftDay(today, LOOKAHEAD_DAYS);
  const { project } = q;
  const [mine, projectBoard] = await Promise.all([
    listMyOpenCards(q.userId, { ownUnassigned: true }),
    project
      ? loadProjectTaskBoard(project.id, q.userId).catch((error: unknown) => {
          log.warn(`project board skipped: ${(error as Error).message}`);
          return null;
        })
      : Promise.resolve(null),
  ]);
  const board = projectBoard?.board ?? null;
  const cards = [
    ...mine,
    ...(board
      ? projectBoard!.tasks.map((t) => ({
          boardId: board.id,
          boardTitle: board.title,
          cardId: t.cardId,
          title: t.title,
          dueDate: t.dueDate,
        }))
      : []),
  ];
  const byKey = new Map<string, PersonalOccasion>();
  for (const card of cards) {
    if (!card.dueDate || card.dueDate < today || card.dueDate > last) continue;
    const key = `card:${card.boardId}:${card.cardId}:${card.dueDate}`;
    const title = clean(card.title, NAME_MAX);
    byKey.set(key, {
      kind: 'karte',
      key,
      text: `fällig ${card.dueDate} · Karte „${title}“ · Board „${clean(card.boardTitle, NAME_MAX)}“`,
      label: `Karte „${title}“, fällig ${card.dueDate}`,
      url: `/boards/${card.boardId}?card=${encodeURIComponent(card.cardId)}`,
    });
  }
  return [...byKey.values()];
}

/**
 * Beiträge anderer seit `since`; die Mitgliedschaft prüft das Statement selbst.
 * Ohne `projectId` aus allen aktiven Projekten außer dem System-Projekt und archivierten.
 */
export async function loadProjectPosts(q: {
  userId: string;
  projectId: string | null;
  since: Date;
}) {
  return (await getPostgresInstance().query(
    `SELECT p.id::text AS id, p.body, to_char(p.created_at, 'YYYY-MM-DD') AS day,
            s.id::text AS share_id, a.display_name AS author,
            g.id::text AS group_id, g.name AS group_name
       FROM group_posts p
       JOIN groups g ON g.id = p.group_id AND g.deleted_at IS NULL
        AND g.austausch_enabled IS DISTINCT FROM false
       JOIN group_memberships gm ON gm.group_id = p.group_id AND gm.user_id = $2::uuid
        AND gm.is_active = TRUE
       JOIN group_content_shares s
         ON s.content_type = 'group_post' AND s.content_id = p.id::text AND s.group_id = p.group_id
       LEFT JOIN profiles a ON a.id = p.author_id
      WHERE ($1::uuid IS NULL AND g.is_system IS NOT TRUE AND g.archived_at IS NULL
             OR p.group_id = $1::uuid)
        AND p.author_id IS DISTINCT FROM $2::uuid
        AND p.body <> '' AND p.created_at >= $3::timestamptz
      ORDER BY p.created_at DESC
      LIMIT 30`,
    [q.projectId, q.userId, q.since.toISOString()]
  )) as Array<{
    id: string;
    body: string;
    day: string;
    share_id: string;
    author: string | null;
    group_id: string;
    group_name: string;
  }>;
}

async function postOccasions(q: OccasionQuery): Promise<PersonalOccasion[]> {
  const { project } = q;
  if (!project) return [];
  const rows = await loadProjectPosts({
    userId: q.userId,
    projectId: project.id,
    since: lookback(q.now),
  });
  return rows.map((r) => {
    const who = clean(r.author ?? 'einem Mitglied', NAME_MAX);
    return {
      kind: 'beitrag' as const,
      key: `post:${r.id}`,
      text: `${r.day} · Beitrag von ${who} im Projekt „${project.name}“: ${clean(r.body, TEXT_MAX)}`,
      label: `Beitrag von ${who} im Projekt „${project.name}“`,
      url: `/projekte/${project.id}?beitrag=${r.share_id}`,
    };
  });
}

const lookback = (now: Date) => new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000);

/** Neue Dateien in den gewählten Ordnern. Ein Ordner, der scheitert, fehlt still. */
export async function loadNewFiles(
  userId: string,
  folders: FriendPrefs['cloudFolders'],
  since: Date
): Promise<PersonalOccasion[]> {
  if (folders.length === 0) return [];
  // Nur über die Verbindungen der Person: eine gespeicherte Id, die ihr nicht
  // (mehr) gehört, trifft keine Wurzel.
  const roots = new Map(
    (await listAllCloudRoots(userId)).filter((r) => r.isActive).map((r) => [r.connectionId, r])
  );
  const lists = await Promise.all(
    folders.map((folder) =>
      safe(
        'folder',
        async () => {
          const root = roots.get(folder.connectionId);
          if (!root) return [];
          const listing = await getCloudProvider(root.providerId).list(root, folder.path, {
            recursive: true,
            maxDepth: FOLDER_DEPTH,
          });
          // Der Anbieter zählt in Listenreihenfolge, nicht nach Datum: was über
          // seine Obergrenze hinausgeht, kann gerade das Neue sein.
          if (listing.truncated) {
            log.warn(
              `folder listing cut at ${listing.entries.length} entries, new files may be missing`
            );
          }
          const where = clean(
            [cloudRootLabel(root), folder.path].filter(Boolean).join('/'),
            NAME_MAX
          );
          return listing.entries
            .filter((e) => !e.isDirectory && e.lastModified !== null && e.lastModified >= since)
            .sort((a, b) => b.lastModified!.getTime() - a.lastModified!.getTime())
            .map((e): PersonalOccasion => {
              const name = clean(e.name, NAME_MAX);
              const day = berlinDay(e.lastModified!);
              return {
                kind: 'datei',
                key: `file:${folder.connectionId}:${e.path}:${e.lastModified!.toISOString()}`,
                text: `${day} · Datei „${name}“ in „${where}“ (Inhalt nicht gelesen)`,
                label: `Datei „${name}“ in „${where}“`,
                url: null,
              };
            });
        },
        ITEM_TIMEOUT_MS
      )
    )
  );
  return lists.flat();
}

/**
 * Termine aus allen verbundenen Kalendern, wie der Anbieter sie liefert.
 * `calendars` zählt die verbundenen, `failed` die davon nicht lesbaren.
 */
export async function loadUpcomingEvents(userId: string, start: Date, end: Date) {
  const connected = new Set(
    (await ConnectionService.listConnections(userId))
      .filter((c) => c.connected)
      .map((c) => c.provider)
  );
  const providers = FRIEND_CALENDAR_PROVIDERS.filter((p) => connected.has(p));
  let failed = 0;
  const lists = await Promise.all(
    providers.map(async (provider) => {
      try {
        const load = async () => {
          const { accessToken } = await ConnectionService.getConnection(userId, provider);
          const { events } = await readCalendar(
            provider,
            accessToken,
            start.toISOString(),
            end.toISOString()
          );
          return events.map((event) => ({ ...event, provider }));
        };
        return await withTimeout(load(), ITEM_TIMEOUT_MS, 'friend calendar');
      } catch (error) {
        failed += 1;
        log.warn(`calendar skipped: ${(error as Error).message}`);
        return [];
      }
    })
  );
  return { events: lists.flat(), calendars: providers.length, failed };
}

async function calendarOccasions(q: OccasionQuery): Promise<PersonalOccasion[]> {
  const { events } = await loadUpcomingEvents(
    q.userId,
    q.now,
    new Date(q.now.getTime() + LOOKAHEAD_DAYS * 86_400_000)
  );
  return events
    .filter((e) => e.title.trim())
    .map((e): PersonalOccasion => {
      const title = clean(e.title, NAME_MAX);
      // Ganztägige Termine tragen ein nacktes Datum; `berlinDay` träfe es auch, aber über UTC.
      const day = e.allDay ? e.start.slice(0, 10) : berlinDay(new Date(e.start));
      return {
        kind: 'termin',
        key: `event:${e.provider}:${e.id}:${e.start}`,
        text: `${day} · Termin „${title}“`,
        label: `Termin „${title}“, ${day}`,
        url: null,
      };
    });
}

/** Eine Quelle, die scheitert, liefert nichts. Nur die Meldung ins Log, nie die Anfrage (Token). */
async function safe(
  what: string,
  load: () => Promise<PersonalOccasion[]>,
  ms = TIMEOUT_MS
): Promise<PersonalOccasion[]> {
  try {
    return await withTimeout(load(), ms, `friend ${what}`);
  } catch (error) {
    log.warn(`${what} skipped: ${(error as Error).message}`);
    return [];
  }
}

/** Alles, was die Person freigegeben hat und dieser Friend noch nicht vorgelegt hat. */
export async function loadPersonalOccasions(
  q: OccasionQuery,
  seen: ReadonlySet<string>
): Promise<PersonalOccasion[]> {
  const none = Promise.resolve<PersonalOccasion[]>([]);
  const lists = await Promise.all([
    q.prefs.readBoards ? safe('cards', () => cardOccasions(q)) : none,
    q.prefs.readBoards ? safe('project posts', () => postOccasions(q)) : none,
    q.prefs.cloudFolders.length > 0
      ? safe('folders', () => loadNewFiles(q.userId, q.prefs.cloudFolders, lookback(q.now)))
      : none,
    q.prefs.readCalendar ? safe('calendars', () => calendarOccasions(q)) : none,
  ]);
  return lists.flatMap((list) => list.filter((o) => !seen.has(o.key)).slice(0, PER_SOURCE_MAX));
}
