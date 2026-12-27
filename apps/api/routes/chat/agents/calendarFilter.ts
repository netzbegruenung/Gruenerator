/**
 * Die Filter und Zeilen von `kalender_lesen` (`meetingTools.ts`): Kalender,
 * Kinds und Suchbegriff wählen aus der fertigen Ansicht, gelesen wird nicht anders.
 */
import { type CalendarEntry, type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { buildGroupSlug } from '@gruenerator/shared/utils';
import { z } from 'zod';

import { APP_BASE_URL } from '../../../config/mcpServer.js';
import { listCalendars } from '../../../services/calendar/events/calendarRepository.js';
import { readEventDetails } from '../../../services/calendar/events/eventRepository.js';
import { findGroups } from '../../../services/groups/groupQueries.js';

import { ToolRefusal } from './personalToolRun.js';

/** „Termine“ ist der eigene Kalender ohne eigene Zeile. */
export const DEFAULT_CALENDAR = 'Termine';
const NOTE_MAX = 200;
const OWN_PATH = '/meetings/kalender/mein?';
const PROJECT_PATH = /^\/meetings\/kalender\/([^?]+)\?/;

export const SOURCE: Record<CalendarSource, { entry: string; source: string }> = {
  recording: { entry: 'Aufnahme', source: 'Aufnahmen' },
  poll: { entry: 'Grudel', source: 'Grudels' },
  card: { entry: 'Aufgabe fällig', source: 'Aufgaben der Boards' },
  'google-calendar': { entry: 'Google Kalender', source: 'Google Kalender' },
  'microsoft-calendar': { entry: 'Outlook', source: 'Outlook' },
  event: { entry: 'Termin', source: 'eigene Termine' },
  subscription: { entry: 'abonnierter Kalender', source: 'abonnierte Kalender' },
};

const KINDS = {
  aufnahmen: 'recording',
  grudels: 'poll',
  aufgaben: 'card',
  termine: 'event',
  google: 'google-calendar',
  outlook: 'microsoft-calendar',
  abos: 'subscription',
} as const satisfies Record<string, CalendarSource>;

export const calendarKindSchema = z.enum(
  Object.keys(KINDS) as [keyof typeof KINDS, ...(keyof typeof KINDS)[]]
);

export interface CalendarFilter {
  kalender?: string | undefined;
  quellen?: z.infer<typeof calendarKindSchema>[] | undefined;
  suche?: string | undefined;
}

const lower = (text: string) => text.toLocaleLowerCase('de');

const isDefault = (entry: CalendarEntry) =>
  entry.source === 'event' && entry.calendarId === null && !!entry.path?.startsWith(OWN_PATH);

/** Der gemeinte Kalender: welche Einträge dazugehören und welche Quelle ihn liefert. */
async function namedCalendar(userId: string, view: CalendarView, wanted: string) {
  const options = [
    { name: DEFAULT_CALENDAR, source: 'event' as const, id: null, has: isDefault },
    ...(await listCalendars(userId)).map(({ id, name }) => ({
      name,
      source: 'event' as const,
      id,
      has: (e: CalendarEntry) => e.source === 'event' && e.calendarId === id,
    })),
    // Über MCP ist die Liste leer: Abos werden dort nie gelesen.
    ...view.subscriptions.map(({ id, name }) => ({
      name,
      source: 'subscription' as const,
      id,
      has: (e: CalendarEntry) => e.source === 'subscription' && e.calendarId === id,
    })),
  ];
  const needle = lower(wanted.trim());
  const exact = options.filter((o) => lower(o.name) === needle);
  const matches = exact.length > 0 ? exact : options.filter((o) => lower(o.name).includes(needle));
  const names = (list: typeof options) => list.map((o) => `„${o.name}“`).join(', ');
  if (matches.length === 0) {
    throw new ToolRefusal(`Kein Kalender „${wanted}“. Vorhanden: ${names(options)}.`);
  }
  if (exact.length === 0 && matches.length > 1) {
    throw new ToolRefusal(`Mehrere Kalender passen zu „${wanted}“: ${names(matches)}. Frag nach.`);
  }
  return matches;
}

type Details = Awaited<ReturnType<typeof readEventDetails>>;

/** Namen zu den Kennungen in den Einträgen; ein Ausfall lässt nur den Namen weg. */
async function namesFor(userId: string, entries: readonly CalendarEntry[]) {
  const calendars = new Map<string, string>();
  const projects = new Map<string, string>();
  if (entries.some((e) => e.source === 'event' && e.calendarId)) {
    for (const c of await listCalendars(userId).catch(() => [])) calendars.set(c.id, c.name);
  }
  if (entries.some((e) => e.source === 'event' && !e.path?.startsWith(OWN_PATH))) {
    for (const g of await findGroups(userId, '', 200).catch(() => [])) {
      if (!g.role) continue;
      projects.set(g.id, g.name);
      if (g.slug_suffix) projects.set(buildGroupSlug(g.name, g.slug_suffix), g.name);
    }
  }
  return { calendars, projects };
}

/**
 * Die ausgewählten Einträge, was nach ihrer Kennung dazu zu sagen ist, und was
 * von den gefragten Quellen fehlt.
 */
export async function selectEntries(
  userId: string,
  view: CalendarView,
  { kalender, quellen, suche }: CalendarFilter,
  projekt: string | null
) {
  const chosen = kalender ? await namedCalendar(userId, view, kalender) : null;
  const kinds = quellen?.length ? new Set<CalendarSource>(quellen.map((q) => KINDS[q])) : null;
  let entries = view.entries.filter(
    (e) => (!kinds || kinds.has(e.source)) && (!chosen || chosen.some((c) => c.has(e)))
  );

  const eventIds = entries.filter((e) => e.source === 'event').map((e) => e.id);
  let details: Details = new Map();
  let detailsFailed = false;
  if (eventIds.length > 0) {
    try {
      details = await readEventDetails(userId, eventIds);
    } catch {
      detailsFailed = true;
    }
  }
  if (suche) {
    const needle = lower(suche);
    entries = entries.filter((e) => {
      const detail = details.get(e.id);
      return [e.title, detail?.location, detail?.description].some(
        (text) => text && lower(text).includes(needle)
      );
    });
  }

  const names = await namesFor(userId, entries);
  const subscriptions = new Map(view.subscriptions.map((s) => [s.id, s.name]));
  const containerOf = (e: CalendarEntry): string | null => {
    if (e.source === 'subscription') {
      const name = e.calendarId && subscriptions.get(e.calendarId);
      return name ? `Kalender „${name}“` : null;
    }
    if (projekt) return `Projekt „${projekt}“`;
    if (e.source !== 'event') return null;
    if (isDefault(e)) return `Kalender „${DEFAULT_CALENDAR}“`;
    if (e.calendarId) {
      const name = names.calendars.get(e.calendarId);
      return name ? `Kalender „${name}“` : null;
    }
    const slug = e.path && PROJECT_PATH.exec(e.path)?.[1];
    const name = slug && names.projects.get(slug);
    return name ? `Projekt „${name}“` : null;
  };
  // Notizen erst, wenn die Auswahl enger ist: sie sind lang und oft fremd.
  const withNotes = !!(kalender || suche || projekt);

  /** Alles nach der Uhrzeit. */
  const describe = (e: CalendarEntry): string => {
    const container = containerOf(e);
    const detail = details.get(e.id);
    const note = detail?.description?.replace(/\s+/g, ' ').trim();
    return [
      `„${e.title}“ (${[SOURCE[e.source].entry, container].filter(Boolean).join(', ')})`,
      detail?.location ? `Ort: ${detail.location}` : null,
      withNotes && note
        ? `Notiz: ${note.length > NOTE_MAX ? `${note.slice(0, NOTE_MAX)}…` : note}`
        : null,
      e.path ? `${APP_BASE_URL}${e.path}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const asked = (source: CalendarSource) =>
    (!kinds || kinds.has(source)) && (!chosen || chosen.some((c) => c.source === source));
  const subscriptionIds = chosen?.flatMap((c) => (c.source === 'subscription' ? [c.id] : []));
  const unreadable = view.unavailable.filter(asked).flatMap((source) => {
    if (source !== 'subscription') return [SOURCE[source].source];
    const broken = view.subscriptions.filter(
      (s) => s.status !== 'ok' && (!subscriptionIds || subscriptionIds.includes(s.id))
    );
    if (broken.length === 0) return subscriptionIds ? [] : [SOURCE.subscription.source];
    return broken.map(
      (s) =>
        `abonnierter Kalender „${s.name}“ (${s.status === 'incomplete' ? 'unvollständig' : 'nicht lesbar'})`
    );
  });
  if (detailsFailed && asked('event')) unreadable.push('Ort und Notiz der Termine');

  return {
    entries,
    describe,
    unreadable,
    filtered: !!(kalender || suche || kinds),
  };
}
