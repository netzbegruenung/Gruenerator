/**
 * Die Filter und Zeilen von `kalender_lesen` (`meetingTools.ts`): Kalender,
 * Kinds und Suchbegriff wählen aus der fertigen Ansicht, gelesen wird nicht anders.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { appointmentProjectRef, buildGroupSlug } from '@gruenerator/shared/utils';
import { z } from 'zod';

import { APP_BASE_URL } from '../../../config/mcpServer.js';
import { listCalendars } from '../../../services/calendar/events/calendarRepository.js';
import { readEventDetails } from '../../../services/calendar/events/eventRepository.js';
import { findGroups } from '../../../services/groups/groupQueries.js';

import { NAME_DATA_NOTE, oneLine } from './oneLine.js';
import { matchByName, ToolRefusal } from './personalToolRun.js';

/** „Termine“ ist der eigene Kalender ohne eigene Zeile. */
export const DEFAULT_CALENDAR = 'Termine';
const NOTE_MAX = 200;

/**
 * Die Wörter je Quelle: Eintrag, Mehrzahl und `kind` für den Filter `quellen`.
 * Die Reihenfolge ist die der Werte im Werkzeugschema.
 */
export const SOURCE = {
  recording: { entry: 'Aufnahme', source: 'Aufnahmen', kind: 'aufnahmen' },
  poll: { entry: SCHEDULE_POLL_COPY.name, source: SCHEDULE_POLL_COPY.plural, kind: 'grudels' },
  card: { entry: 'Aufgabe fällig', source: 'Aufgaben der Boards', kind: 'aufgaben' },
  event: { entry: 'Termin', source: 'eigene Termine', kind: 'termine' },
  'google-calendar': { entry: 'Google Kalender', source: 'Google Kalender', kind: 'google' },
  'microsoft-calendar': { entry: 'Outlook', source: 'Outlook', kind: 'outlook' },
  subscription: { entry: 'abonnierter Kalender', source: 'abonnierte Kalender', kind: 'abos' },
} as const satisfies Record<CalendarSource, { entry: string; source: string; kind: string }>;

type Kind = (typeof SOURCE)[CalendarSource]['kind'];

export const calendarKindSchema = z.enum(
  Object.values(SOURCE).map((s) => s.kind) as [Kind, ...Kind[]]
);

export interface CalendarFilter {
  kalender?: string | undefined;
  quellen?: z.infer<typeof calendarKindSchema>[] | undefined;
  suche?: string | undefined;
}

const lower = (text: string) => text.toLocaleLowerCase('de');

/** Ein Termin-Link ohne Projekt. */
const isOwnPath = (path: string | null) => !!path && appointmentProjectRef(path) === null;

const isDefault = (entry: CalendarEntry) =>
  entry.source === 'event' && entry.calendarId === null && isOwnPath(entry.path);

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
  const { matches, exact } = matchByName(options, (o) => o.name, wanted);
  const names = (list: typeof options) => list.map((o) => `„${oneLine(o.name)}“`).join(', ');
  if (matches.length === 0) {
    throw new ToolRefusal(
      `Kein Kalender „${oneLine(wanted)}“. Vorhanden: ${names(options)}. ${NAME_DATA_NOTE}`
    );
  }
  if (!exact && matches.length > 1) {
    throw new ToolRefusal(
      `Mehrere Kalender passen zu „${oneLine(wanted)}“: ${names(matches)}. Frag nach. ${NAME_DATA_NOTE}`
    );
  }
  return matches;
}

type Details = Awaited<ReturnType<typeof readEventDetails>>;

/** Namen zu den Kennungen in den Einträgen; ein Ausfall lässt nur den Namen weg. */
async function namesFor(userId: string, entries: readonly CalendarEntry[]) {
  const calendars = new Map<string, string>();
  const projects = new Map<string, string>();
  if (entries.some((e) => e.source === 'event' && e.calendarId)) {
    // swallow-ok: only the calendar's name is missing then, the entries stay complete
    for (const c of await listCalendars(userId).catch(() => [])) calendars.set(c.id, c.name);
  }
  if (entries.some((e) => e.source === 'event' && !isOwnPath(e.path))) {
    // swallow-ok: only the project's name is missing then, the entries stay complete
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
  const kinds = quellen?.length ? new Set<Kind>(quellen) : null;
  const ofKind = (source: CalendarSource) => !kinds || kinds.has(SOURCE[source].kind);
  let entries = view.entries.filter(
    (e) => ofKind(e.source) && (!chosen || chosen.some((c) => c.has(e)))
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
  const names = await namesFor(userId, entries);
  const subscriptions = new Map(view.subscriptions.map((s) => [s.id, s.name]));
  const containerOf = (e: CalendarEntry): { kind: 'Kalender' | 'Projekt'; name: string } | null => {
    const container = (kind: 'Kalender' | 'Projekt', name: string | null | undefined) =>
      name ? { kind, name: oneLine(name) } : null;
    if (e.source === 'subscription') {
      return container('Kalender', e.calendarId && subscriptions.get(e.calendarId));
    }
    if (projekt) return container('Projekt', projekt);
    if (e.source !== 'event') return null;
    if (isDefault(e)) return container('Kalender', DEFAULT_CALENDAR);
    if (e.calendarId) return container('Kalender', names.calendars.get(e.calendarId));
    const slug = e.path && appointmentProjectRef(e.path);
    return container('Projekt', slug && names.projects.get(slug));
  };
  if (suche) {
    const needle = lower(suche);
    entries = entries.filter((e) => {
      const detail = details.get(e.id);
      // „was ist beim KV" sucht oft nach dem Namen des Projekts oder Kalenders.
      const place = projekt || kalender || isDefault(e) ? null : containerOf(e)?.name;
      return [e.title, detail?.location, detail?.description, place].some(
        (text) => text && lower(text).includes(needle)
      );
    });
  }
  // Notizen erst, wenn die Auswahl enger ist: sie sind lang und oft fremd.
  const withNotes = !!(kalender || suche || projekt);

  /** Alles nach der Uhrzeit. */
  const describe = (e: CalendarEntry): string => {
    const container = containerOf(e);
    const detail = details.get(e.id);
    const note = oneLine(detail?.description ?? '');
    return [
      `„${oneLine(e.title)}“ (${[SOURCE[e.source].entry, container && `${container.kind} „${container.name}“`].filter(Boolean).join(', ')})`,
      detail?.location ? `Ort: ${oneLine(detail.location)}` : null,
      withNotes && note
        ? `Notiz: ${note.length > NOTE_MAX ? `${note.slice(0, NOTE_MAX)}…` : note}`
        : null,
      e.path ? `${APP_BASE_URL}${e.path}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const asked = (source: CalendarSource) =>
    ofKind(source) && (!chosen || chosen.some((c) => c.source === source));
  const subscriptionIds = chosen?.flatMap((c) => (c.source === 'subscription' ? [c.id] : []));
  const unreadable = view.unavailable.filter(asked).flatMap((source) => {
    if (source !== 'subscription') return [SOURCE[source].source];
    const broken = view.subscriptions.filter(
      (s) => s.status !== 'ok' && (!subscriptionIds || subscriptionIds.includes(s.id))
    );
    if (broken.length === 0) return subscriptionIds ? [] : [SOURCE.subscription.source];
    return broken.map(
      (s) =>
        `abonnierter Kalender „${oneLine(s.name)}“ (${s.status === 'incomplete' ? 'unvollständig' : 'nicht lesbar'})`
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
