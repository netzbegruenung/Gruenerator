/**
 * Alles, was das Tagesbriefing über eine Person wissen muss — parallel gelesen,
 * jede Quelle für sich, damit eine ausgefallene nur ihren Abschnitt kostet und
 * nicht das Briefing. Nur, was die Person selbst erreicht und eingeschaltet hat.
 * Boards und Kalender melden einen Ausfall über `unreadable`: „nicht lesbar“
 * ist nie „nichts fällig“.
 *
 * Zustände (Karten, Termine) kommen jeden Tag, Neuigkeiten einmal: was in
 * `friend_runs.seen` steht, fehlt hier.
 */
import { type CalendarEntry, type FriendPrefsOf } from '@gruenerator/contracts';
import { LANDESVERBAENDE, landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { type UserRole } from '@gruenerator/shared/roles';

import { getCollectionDefaultFilter } from '../../../config/systemCollectionsConfig.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createLogger } from '../../../utils/logger.js';
import { withTimeout } from '../../../utils/withTimeout.js';
import { listMyOpenCards } from '../../boards/myOpenCards.js';
import { getLagebild } from '../../briefing/lagebild.js';
import { getRecentPartyNews } from '../../briefing/partyNews.js';
import { berlinClock, berlinDay, berlinHour, daysBetween, shiftDay } from '../../briefing/time.js';
import { loadCalendarView } from '../../calendar/calendarView.js';
import { loadSubscriptions } from '../../calendar/ics/subscriptions.js';
import { NOT_VORLAGE_SNAPSHOT } from '../../canvas/canvasRepository.js';
import { getRecentLvArticlesFor } from '../../monitor/ContentSyncEventsService.js';
import { loadMemoryLines } from '../friendInputs.js';
import { loadSeen } from '../friendLedger.js';
import { roleContextLine, type FriendProfile } from '../friendProfile.js';
import { loadNewFiles, loadProjectPosts, loadUpcomingEvents } from '../personalOccasions.js';

import { oneLine } from './composeBriefing.js';

import type { BriefingLocale, LvNewsItem } from '../../briefing/types.js';
import type {
  BriefingEvent,
  BriefingInputs,
  BriefingNews,
  CardHistory,
  RecentWorkItem,
} from './types.js';

const log = createLogger('briefing:inputs');

/** Wie weit „zuletzt" zurückreicht. */
const RECENT_DAYS = 14;
const RECENT_LIMIT = 5;
/** Neuigkeiten reichen bis zum letzten Briefing zurück, mindestens und höchstens so viele Tage. */
const NEWS_MIN_DAYS = 3;
const NEWS_MAX_DAYS = 14;
/** Mehr, als gezeigt wird: Gesehenes fällt weg. */
const NEWS_LIMIT = 6;
/** So lange zählt, wie oft eine Karte schon im Briefing stand. */
const CARD_HISTORY_DAYS = 60;
const SOURCE_TIMEOUT_MS = 20_000;

/** Eine Quelle, die scheitert oder zu lange braucht, kostet nur ihren Abschnitt. */
async function safe<T>(label: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await withTimeout(run(), SOURCE_TIMEOUT_MS, `briefing ${label}`);
  } catch (error) {
    log.warn(`${label} unavailable: ${(error as Error).message}`);
    return fallback;
  }
}

function asTags(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === 'string') : [];
}

export async function loadRecentWork(userId: string): Promise<RecentWorkItem[]> {
  const db = getPostgresInstance();
  const [chats, docs] = await Promise.all([
    db.query(
      `SELECT t.id, t.title, COALESCE(t.tags, '[]'::jsonb) AS tags, t.updated_at
       FROM chat_threads t
       WHERE t.user_id = $1 AND t.deleted_at IS NULL
         AND COALESCE(t.status, 'regular') = 'regular'
         AND COALESCE(t.thread_type, 'chat') = 'chat' AND t.doc_id IS NULL AND t.site_id IS NULL
         AND t.is_temporary = false
         AND t.friend_id IS NULL
         AND t.title IS NOT NULL AND btrim(t.title) <> ''
         AND t.updated_at > now() - make_interval(days => $2)
         AND EXISTS (SELECT 1 FROM chat_messages m WHERE m.thread_id = t.id AND m.role = 'user')
         AND NOT EXISTS (SELECT 1 FROM daily_briefings b WHERE b.thread_id = t.id)
       ORDER BY t.updated_at DESC
       LIMIT $3`,
      [userId, RECENT_DAYS, RECENT_LIMIT]
    ) as Promise<Array<{ id: string; title: string; tags: unknown; updated_at: Date | string }>>,
    db.query(
      `SELECT cd.id, cd.title, cd.document_subtype, cd.updated_at
       FROM collaborative_documents cd
       WHERE cd.created_by = $1 AND cd.is_deleted = false AND cd.deleted_at IS NULL
         AND COALESCE(cd.document_subtype, '') NOT IN ('boards', 'video')
         AND ${NOT_VORLAGE_SNAPSHOT}
         AND cd.title IS NOT NULL AND btrim(cd.title) <> ''
         AND cd.updated_at > now() - make_interval(days => $2)
       ORDER BY cd.updated_at DESC
       LIMIT $3`,
      [userId, RECENT_DAYS, RECENT_LIMIT]
    ) as Promise<
      Array<{
        id: string;
        title: string;
        document_subtype: string | null;
        updated_at: Date | string;
      }>
    >,
  ]);
  const toDay = (d: Date | string) => berlinDay(new Date(d));
  return [
    ...chats.map((c, i) => ({
      ref: `c${i + 1}`,
      kind: 'chat' as const,
      title: c.title.trim(),
      detail: asTags(c.tags).join(', ') || null,
      day: toDay(c.updated_at),
    })),
    ...docs.map((d, i) => ({
      ref: `d${i + 1}`,
      kind: 'document' as const,
      title: d.title.trim(),
      detail: d.document_subtype,
      day: toDay(d.updated_at),
    })),
  ];
}

/**
 * Der Landesverband für die LV-Zeile: nur bei Landesgeschäftsstellen-Rolle
 * (`landesverbandIdsForRoles` ist ausschließend), nur deutsche LVs — die
 * österreichische Sammlung enthält Programme, keine datierten Neuigkeiten.
 */
export function lvForRoles(
  roles: UserRole[],
  locale: BriefingLocale
): { name: string; codes: string[] } | null {
  for (const id of landesverbandIdsForRoles(roles, locale)) {
    const filter = getCollectionDefaultFilter(`${id}-system`);
    const lv = LANDESVERBAENDE.find((entry) => entry.id === id);
    if (!filter || filter.field !== 'landesverband' || !lv) continue;
    const codes = Array.isArray(filter.value) ? filter.value : [filter.value];
    return { name: lv.title, codes };
  }
  return null;
}

async function loadLvNews(lv: { codes: string[] } | null, days: number): Promise<LvNewsItem[]> {
  if (!lv) return [];
  const articles = await getRecentLvArticlesFor(lv.codes, days, NEWS_LIMIT);
  return articles.map((a) => ({
    title: a.title,
    url: a.sourceUrl,
    sourceName: a.sourceName,
    day: (a.publishedAt ?? a.indexedAt).slice(0, 10),
  }));
}

/** Tage seit dem letzten zugestellten Briefing, begrenzt. */
async function newsDays(userId: string, day: string): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `SELECT max(day)::text AS day FROM friend_runs
     WHERE user_id = $1 AND friend_id = 'assistenz' AND outcome = 'posted' AND day < $2`,
    [userId, day]
  )) as Array<{ day: string | null }>;
  const last = rows[0]?.day;
  const since = last ? daysBetween(last, day) : NEWS_MIN_DAYS;
  return Math.min(NEWS_MAX_DAYS, Math.max(NEWS_MIN_DAYS, since));
}

async function loadCardHistory(userId: string, day: string): Promise<Map<string, CardHistory>> {
  const rows = (await getPostgresInstance().query(
    `SELECT r.day::text AS day, k.key
     FROM friend_runs r, jsonb_array_elements_text(r.seen) AS k(key)
     WHERE r.user_id = $1 AND r.friend_id = 'assistenz' AND r.outcome = 'posted'
       AND r.day < $2::date AND r.day >= $2::date - ${CARD_HISTORY_DAYS}
       AND (k.key LIKE 'stand:karte:%' OR k.key LIKE 'frage:karte:%')
     ORDER BY r.day`,
    [userId, day]
  )) as Array<{ day: string; key: string }>;
  const history = new Map<string, CardHistory>();
  for (const row of rows) {
    const [kind, , ...card] = row.key.split(':');
    const id = card.join(':');
    const past = history.get(id) ?? { shown: 0, lastAsked: null };
    if (kind === 'stand') past.shown += 1;
    else past.lastAsked = row.day;
    history.set(id, past);
  }
  return history;
}

/** Die eigenen offenen Karten; `cards: null`, wenn nichts davon lesbar war. */
async function loadCards(userId: string) {
  let failed = false;
  const cards = await safe('boards', null, () =>
    listMyOpenCards(userId, { ownUnassigned: true, onBoardError: () => (failed = true) })
  );
  const unreadable = failed || cards === null;
  return { cards: unreadable && !cards?.length ? null : cards, unreadable };
}

/** Mitternacht in Berlin zu Beginn des Tages `day`. */
function berlinMidnight(day: string): Date {
  const utc = new Date(`${day}T00:00:00Z`);
  return new Date(utc.getTime() - berlinHour(utc) * 3_600_000);
}

type Appointment = Pick<CalendarEntry, 'title' | 'allDay' | 'start' | 'end'>;

/** Was eine Kalenderquelle ergab: `read`, wenn etwas davon gelesen wurde. */
interface EventSource {
  events: Appointment[];
  read: boolean;
  failed: boolean;
}

const UNREADABLE: EventSource = { events: [], read: false, failed: true };

/** Google und Outlook. */
function connectedEvents(userId: string, now: Date, end: Date): Promise<EventSource> {
  return safe('calendars', UNREADABLE, async () => {
    const { events, calendars, failed } = await loadUpcomingEvents(userId, now, end);
    return { events, read: calendars > failed, failed: failed > 0 };
  });
}

/** Eigene Termine, Projekttermine, festgelegte Grudels und abonnierte Kalender. */
function grueneratorEvents(userId: string, day: string, end: Date): Promise<EventSource>[] {
  return [
    safe('appointments', UNREADABLE, async () => {
      const sources = ['event', 'poll'] as const;
      const { entries, unavailable } = await loadCalendarView({
        userId,
        from: day,
        to: shiftDay(day, 2),
        external: false,
        sources,
      });
      return {
        events: entries,
        read: unavailable.length < sources.length,
        failed: unavailable.length > 0,
      };
    }),
    safe('subscriptions', UNREADABLE, async () => {
      const { entries, subscriptions } = await loadSubscriptions(userId, berlinMidnight(day), end);
      return {
        events: entries,
        read: subscriptions.some((s) => s.status !== 'unavailable'),
        failed: subscriptions.some((s) => s.status !== 'ok'),
      };
    }),
  ];
}

/**
 * Termine von jetzt bis Ende morgen. `events: null` = ausgeschaltet, kein
 * Kalender oder gar nichts lesbar.
 */
async function loadEvents(userId: string, day: string, now: Date, ownCalendar: boolean) {
  const tomorrow = shiftDay(day, 1);
  const end = berlinMidnight(shiftDay(day, 2));
  const sources = await Promise.all([
    connectedEvents(userId, now, end),
    ...(ownCalendar ? grueneratorEvents(userId, day, end) : []),
  ]);
  const told = sources
    .flatMap((source) => source.events)
    // Das Ende eines ganztägigen Termins ist der Folgetag.
    .filter((e) => e.title.trim() && (e.allDay ? e.end.slice(0, 10) > day : new Date(e.end) > now))
    .map((e): BriefingEvent => {
      const start = e.allDay ? e.start.slice(0, 10) : berlinDay(new Date(e.start));
      // Was gestern begann, läuft heute noch: ohne die Uhrzeit von gestern.
      const running = start < day;
      return {
        title: oneLine(e.title),
        day: running ? day : start,
        clock: e.allDay || running ? null : berlinClock(new Date(e.start)),
        ...(running && !e.allDay && { running: true as const }),
      };
    })
    .filter((e) => e.day <= tomorrow)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.clock ?? '').localeCompare(b.clock ?? ''));
  // Wer den Kalender in Google abonniert, hat jeden Termin doppelt.
  const events = [...new Map(told.map((e) => [`${e.day} ${e.clock} ${e.title}`, e])).values()];
  return {
    events: sources.some((source) => source.read) ? events : null,
    unreadable: sources.some((source) => source.failed),
  };
}

async function loadPosts(userId: string, since: Date): Promise<BriefingNews[]> {
  const rows = await loadProjectPosts({ userId, projectId: null, since });
  return rows.map((r) => ({
    key: `post:${r.id}`,
    text: `Beitrag von ${oneLine(r.author ?? 'einem Mitglied')} in „${oneLine(r.group_name)}“`,
    url: `/projekte/${r.group_id}?beitrag=${r.share_id}`,
  }));
}

export async function collectBriefingInputs({
  userId,
  profile,
  prefs,
  day,
  now,
}: {
  userId: string;
  profile: FriendProfile;
  prefs: FriendPrefsOf<'assistenz'>;
  day: string;
  now: Date;
}): Promise<BriefingInputs> {
  const [days, seen, cardHistory] = await Promise.all([
    safe('last briefing', NEWS_MIN_DAYS, () => newsDays(userId, day)),
    safe('seen', new Set<string>(), () => loadSeen(userId, 'assistenz', day)),
    safe('card history', new Map<string, CardHistory>(), () => loadCardHistory(userId, day)),
  ]);
  const since = new Date(now.getTime() - days * 86_400_000);
  const lv = prefs.partyNews ? lvForRoles(profile.roles, profile.locale) : null;
  const none = <T>(value: T) => Promise.resolve(value);
  const [boards, calendar, posts, files, lagebild, lvNews, partyNews, recent, memoryLines] =
    await Promise.all([
      prefs.readBoards ? loadCards(userId) : none({ cards: null, unreadable: false }),
      prefs.readCalendar
        ? loadEvents(userId, day, now, profile.mayUseCalendar)
        : none({ events: null, unreadable: false }),
      prefs.readBoards
        ? safe<BriefingNews[]>('project posts', [], () => loadPosts(userId, since))
        : none([]),
      safe<BriefingNews[]>('folders', [], async () =>
        (await loadNewFiles(userId, prefs.cloudFolders, since)).map((f) => ({
          key: f.key,
          text: f.label,
          url: f.url,
        }))
      ),
      prefs.lagebild
        ? safe('lagebild', null, () => getLagebild(profile.locale === 'de-AT' ? 'at' : 'de'))
        : none(null),
      safe<LvNewsItem[]>('lv news', [], () => loadLvNews(lv, days)),
      prefs.partyNews
        ? safe<LvNewsItem[]>('party news', [], () =>
            getRecentPartyNews(profile.locale, days, NEWS_LIMIT)
          )
        : none([]),
      prefs.recap
        ? safe<RecentWorkItem[]>('recent work', [], () => loadRecentWork(userId))
        : none([]),
      safe('memory', '', () => loadMemoryLines(userId, 'Tagesbriefing', null)),
    ]);
  const unseen = (item: { url: string }) => !seen.has(`news:${item.url}`);
  const freshLv = lvNews.filter(unseen);
  const firstRole = profile.roles[0];
  return {
    userId,
    firstName: profile.firstName,
    locale: profile.locale,
    roleLine: roleContextLine(firstRole),
    ebene: firstRole?.ebene ?? null,
    tone: prefs.tone,
    memoryLines,
    cards: boards.cards,
    events: calendar.events,
    unreadable: [
      ...(boards.unreadable ? (['boards'] as const) : []),
      ...(calendar.unreadable ? (['kalender'] as const) : []),
    ],
    projectNews: [...posts, ...files].filter((n) => !seen.has(n.key)),
    cardHistory,
    unopenedStreak: 0,
    lagebild: lagebild && { ...lagebild, items: lagebild.items.filter(unseen) },
    lvName: freshLv.length > 0 && lv ? lv.name : null,
    lvNews: freshLv,
    partyNews: partyNews.filter(unseen),
    recapOn: prefs.recap,
    recent,
  };
}
