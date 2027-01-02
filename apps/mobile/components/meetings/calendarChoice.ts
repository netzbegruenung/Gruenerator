/**
 * Which calendars there are and which entries are on screen. Groups, names, ids and colours
 * are those of web (`features/meetings/kalender`).
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import {
  type CalendarColor,
  type CalendarEntry,
  type CalendarProvider,
  type CalendarSource,
  type CalendarView,
  type OwnCalendar,
} from '@gruenerator/contracts';
import { CALENDAR_SOURCE_TEXT } from '@gruenerator/shared/utils';

import { mergeEntries } from './monthDays';

/** The `--calendar-*` tokens of web: one value for both themes, 3:1 on either page. */
const HEX = {
  red: '#c13b32',
  orange: '#b85a14',
  yellow: '#94671c',
  green: '#3d7a62',
  teal: '#0f7c86',
  blue: '#3b70b0',
  indigo: '#5a5ec9',
  purple: '#7a64ae',
  pink: '#b83c86',
  rose: '#ac5269',
  brown: '#8a6355',
  olive: '#60762a',
  grey: '#636d7c',
} satisfies Record<CalendarColor | 'indigo' | 'rose' | 'brown' | 'olive' | 'grey', string>;

const KIND_COLOR: Record<CalendarSource, string> = {
  recording: HEX.green,
  poll: HEX.purple,
  card: HEX.yellow,
  event: HEX.brown,
  'google-calendar': HEX.blue,
  'microsoft-calendar': HEX.rose,
  subscription: HEX.grey,
};

/** For projects and subscribed calendars, which have none of their own. */
const AUTOMATIC = [HEX.indigo, HEX.orange, HEX.teal, HEX.pink, HEX.olive, HEX.red, HEX.grey];

const OWN_KINDS = [
  ['recording', 'Aufnahmen'],
  ['poll', SCHEDULE_POLL_COPY.plural],
  ['card', 'Aufgaben'],
  ['event', 'Termine'],
] as const;
const CONNECTED: [CalendarProvider, string][] = [
  ['google-calendar', 'Google'],
  ['microsoft-calendar', 'Outlook'],
];

export interface ChoiceCalendar {
  id: string;
  name: string;
  color: string;
  /** Said on its entries; null for a kind, which the entry names anyway. */
  entryName: string | null;
  isShown: boolean;
  /** A project: off until it is ticked. */
  isOptIn: boolean;
  status: 'nicht lesbar' | 'unvollständig' | null;
}

export interface CalendarGroup {
  label: string;
  calendars: ChoiceCalendar[];
  note: string | null;
}

export type ShownEntry = CalendarEntry & { color: string; calendarName: string | null };

export function calendarGroups({
  view,
  own,
  projects,
  hidden,
  ticked,
}: {
  view: Pick<CalendarView, 'unavailable' | 'connected' | 'subscriptions'> | null;
  own: OwnCalendar[];
  projects: { id: string; name: string }[];
  hidden: string[];
  ticked: string[];
}): CalendarGroup[] {
  const unavailable: CalendarSource[] = view?.unavailable ?? [];
  const calendar = (
    over: Pick<ChoiceCalendar, 'id' | 'name' | 'color'> & Partial<ChoiceCalendar>
  ): ChoiceCalendar => ({
    entryName: null,
    isShown: !hidden.includes(over.id),
    isOptIn: false,
    status: null,
    ...over,
  });
  const kind = (source: CalendarSource, name: string) =>
    calendar({
      id: source,
      name,
      color: KIND_COLOR[source],
      status: unavailable.includes(source) ? 'nicht lesbar' : null,
    });
  // Projects first, so a colour stays when a subscription comes or goes.
  const automatic = (index: number) => AUTOMATIC[index % AUTOMATIC.length] ?? HEX.grey;
  const subscriptions = view?.subscriptions ?? [];
  const groups: CalendarGroup[] = [
    {
      label: 'Meine Kalender',
      note: null,
      calendars: [
        ...OWN_KINDS.map(([source, name]) => kind(source, name)),
        ...own.map(({ id, name, color }) =>
          calendar({
            id: `calendar:${id}`,
            name,
            entryName: name,
            color: HEX[color],
            status: unavailable.includes('event') ? 'nicht lesbar' : null,
          })
        ),
      ],
    },
    {
      label: 'Projekte',
      note: null,
      calendars: projects.map(({ id, name }, index) =>
        calendar({
          id,
          name,
          entryName: name,
          color: automatic(index),
          isOptIn: true,
          isShown: ticked.includes(id),
        })
      ),
    },
    {
      label: 'Abonnierte Kalender',
      // All of them failed at once, so none can be named.
      note:
        unavailable.includes('subscription') && subscriptions.length === 0
          ? CALENDAR_SOURCE_TEXT.subscription.unavailable
          : null,
      calendars: subscriptions.map(({ id, name, status }, index) =>
        calendar({
          id: `subscription:${id}`,
          name,
          entryName: name,
          color: automatic(projects.length + index),
          status:
            status === 'unavailable'
              ? 'nicht lesbar'
              : status === 'incomplete'
                ? 'unvollständig'
                : null,
        })
      ),
    },
    {
      label: 'Verbundene Kalender',
      note:
        view && view.connected === null
          ? 'Ob Kalender verbunden sind, ist gerade nicht bekannt.'
          : null,
      // One that cannot be read may well be connected, so it stays in the list.
      calendars: CONNECTED.filter(
        ([source]) => view?.connected?.includes(source) || unavailable.includes(source)
      ).map(([source, name]) => kind(source, name)),
    },
  ];
  return groups.filter(({ calendars, note }) => calendars.length > 0 || note);
}

const calendarOf = ({ source, calendarId }: CalendarEntry): string => {
  if (!calendarId) return source;
  return `${source === 'subscription' ? 'subscription' : 'calendar'}:${calendarId}`;
};

/**
 * The entries of the ticked calendars, each once. An entry of a calendar that is not in the
 * list (not loaded yet) stays: only what was switched off is left out.
 */
export function shownEntries({
  entries,
  projects,
  groups,
  hidden,
}: {
  /** Of the calendar the page is about. */
  entries: CalendarEntry[];
  /** Of the ticked projects. */
  projects: { id: string; entries: CalendarEntry[] }[];
  groups: CalendarGroup[];
  hidden: string[];
}): ShownEntry[] {
  const known = new Map(groups.flatMap((group) => group.calendars).map((c) => [c.id, c]));
  const paint = (entry: CalendarEntry, id: string): ShownEntry => ({
    ...entry,
    color: known.get(id)?.color ?? KIND_COLOR[entry.source] ?? HEX.grey,
    calendarName: known.get(id)?.entryName ?? null,
  });
  const main = entries
    .filter((entry) => !hidden.includes(calendarOf(entry)))
    .map((entry) => paint(entry, calendarOf(entry)));
  const ofProjects = projects.flatMap((project) =>
    known.get(project.id)?.isShown ? project.entries.map((entry) => paint(entry, project.id)) : []
  );
  // The later one wins: the first project over the next, the own calendar over both.
  return mergeEntries([...ofProjects.reverse(), ...main]);
}
