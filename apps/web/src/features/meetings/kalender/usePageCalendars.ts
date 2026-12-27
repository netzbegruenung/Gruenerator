import { type CalendarSource, type CalendarView, type OwnCalendar } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { useEffect, useState } from 'react';

import { useCalendarStore } from './calendarStore';
import { assignColors, KIND_COLORS } from './colors';
import { type Feed, type PageCalendar } from './feedSources';
import { limited } from './limited';
import { calendarKeys, loadCalendar, loadProjectCalendar } from './loadCalendar';
import { type useCalendarProjects } from './projects';
import { OWN_SOURCES, SOURCE_IDS, useMayReadSource } from './sources';
import { type useOwnCalendars } from './useOwnCalendars';

const MY_FEED: Feed = { key: calendarKeys.mine, load: loadCalendar, project: null };

/** Which calendars the page shows, in which colour, and what it could not find out. */
export function usePageCalendars({
  slug,
  projects,
  own,
  subscriptions,
}: {
  /** The project the page is about; null for „Mein Kalender“. */
  slug: string | null;
  projects: ReturnType<typeof useCalendarProjects>;
  own: ReturnType<typeof useOwnCalendars>;
  /** The last known ones; null until an answer says which there are. */
  subscriptions: CalendarView['subscriptions'] | null;
}) {
  const hidden = useCalendarStore((state) => state.hidden);
  const ticked = useCalendarStore((state) => state.projects);
  const colors = useCalendarStore((state) => state.colors);
  const holding = useCalendarStore((state) => state.holding);
  const chosen = useCalendarStore((state) => state.chosen);
  const keepColors = useCalendarStore((state) => state.keepColors);
  const mayRead = useMayReadSource();
  const ownCalendars = own.data ?? [];
  const inAddress = slug && (extractSlugSuffix(slug) ?? slug);
  const project = projects.all.find((g) => g.id === slug || g.slug_suffix === inAddress);
  /** The same for both addresses of a project, and after it is renamed. */
  const projectKey = project?.slug_suffix ?? inAddress;
  // The ticked projects wait for each other, never the own calendar for them.
  const [loadTicked] = useState(() =>
    limited(3, (id: string, from: string, to: string, signal: AbortSignal) => {
      // Its range was left while it waited.
      signal.throwIfAborted();
      return loadProjectCalendar(id, from, to);
    })
  );
  const main: Feed = slug
    ? {
        key: calendarKeys.project(slug),
        load: (from, to) => loadProjectCalendar(slug, from, to),
        project: null,
        ...(project && { groupId: project.id }),
      }
    : MY_FEED;
  const ofKind = (kind: CalendarSource): PageCalendar => {
    const id = projectKey ? `project:${projectKey}:${kind}` : kind;
    const color = KIND_COLORS[kind];
    return {
      id,
      feed: main,
      kind,
      // „Termine“ holds what is in none of the own calendars.
      ...(kind === 'event' && !slug && { except: ownCalendars.map((other) => other.id) }),
      color,
      isShown: !hidden.includes(id),
    };
  };
  const ofOwn = ({ id, name, color }: OwnCalendar): PageCalendar => ({
    id: `calendar:${id}`,
    feed: main,
    kind: 'event',
    calendarId: id,
    name,
    color,
    isShown: !hidden.includes(`calendar:${id}`),
  });
  const ofProject = ({ id, name }: (typeof projects.listed)[number]): PageCalendar => ({
    id,
    feed: {
      key: calendarKeys.project(id),
      load: (from, to, { signal }) => loadTicked(id, from, to, signal),
      project: name,
      groupId: id,
    },
    kind: null,
    color: null,
    isShown: ticked.includes(id),
  });
  const ofSubscription = ({ id }: CalendarView['subscriptions'][number]): PageCalendar => ({
    id: `subscription:${id}`,
    feed: main,
    kind: 'subscription',
    calendarId: id,
    color: null,
    isShown: !hidden.includes(`subscription:${id}`),
  });
  // The order of the sidebar: an entry of several calendars shows in the first of them.
  const ownSources = OWN_SOURCES.filter(mayRead);
  const unpainted = slug
    ? ownSources.map(ofKind)
    : [
        ofKind('event'),
        ...ownCalendars.map(ofOwn),
        ...ownSources.filter((kind) => kind !== 'event').map(ofKind),
        ...projects.listed.map(ofProject),
        ...(subscriptions ?? []).map(ofSubscription),
        ...SOURCE_IDS.filter((kind) => !OWN_SOURCES.includes(kind)).map(ofKind),
      ];
  // Projects and subscribed calendars are given a colour; the kinds have theirs. Subscribed
  // ones after the projects, which stand above them in the sidebar.
  // Not before the own colours are known, which count as taken.
  const isOwnPending = !slug && own.isPending;
  const toPaint = unpainted.filter(
    ({ id, kind, isShown }) =>
      !isOwnPending &&
      isShown &&
      (!kind || (kind === 'subscription' && !projects.query.isPending)) &&
      !chosen[id]
  );
  /** Calendars the page does not list only because it does not know them yet. */
  const notYetListed = slug
    ? []
    : [
        ...(projects.query.data ? [] : ticked),
        ...(subscriptions
          ? []
          : [...holding, ...Object.keys(chosen)].filter(
              (id) => id.startsWith('subscription:') && !hidden.includes(id)
            )),
      ];
  const taken = [
    ...unpainted.flatMap(({ id, name, color, isShown }) =>
      isShown ? (chosen[id] ?? (name ? color : null) ?? []) : []
    ),
    ...[...new Set(notYetListed)].flatMap((id) => chosen[id] ?? colors[id] ?? []),
  ];
  const given = assignColors(
    toPaint.map(({ id }) => id),
    colors,
    new Set(holding),
    taken
  );
  const calendars: PageCalendar[] = unpainted.map((calendar) => ({
    ...calendar,
    color:
      chosen[calendar.id] ?? given[calendar.id] ?? calendar.color ?? colors[calendar.id] ?? null,
  }));
  useEffect(() => keepColors(given));
  const isWaiting = !slug && ticked.length > 0;
  const unknown = {
    isPending: (isWaiting && projects.query.isPending) || isOwnPending,
    problems: [
      ...(isWaiting && projects.query.isError && !projects.query.data
        ? ['Deine Projekte konnten nicht geladen werden. Ihre Termine fehlen hier.']
        : []),
      // A project's page has „Neu“ and the selection only with the project known.
      ...(slug && projects.query.isError && !projects.query.data
        ? ['Deine Projekte konnten nicht geladen werden. Eintragen geht gerade nicht.']
        : []),
      ...(!slug && own.isError && !own.data
        ? ['Deine eigenen Kalender konnten nicht geladen werden. Ihre Termine fehlen hier.']
        : []),
    ],
    retry: () => {
      if (projects.query.isError) void projects.query.refetch();
      if (own.isError) void own.refetch();
    },
  };
  return { project, main, calendars, unknown };
}
