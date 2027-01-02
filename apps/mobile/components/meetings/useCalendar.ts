import { CALENDAR_MAX_DAYS, type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useUserGroups } from '@gruenerator/shared/groups';
import { useAuth } from '@gruenerator/shared/hooks';
import { addDays, berlinDay, upcomingEntries } from '@gruenerator/shared/utils';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { useCalendarChoiceStore } from '../../stores/calendarChoiceStore';

import { calendarGroups, shownEntries } from './calendarChoice';
import { sourceText } from './CalendarEntryRow';
import { mergeEntries, monthOf, monthWeeks, spanEnd } from './monthDays';
import { useReload } from './OverviewList';

const RECENT_DAYS = 30;

export const PROJECT_NOT_FOUND = 'Projekt nicht gefunden.';

/** Whoever may use the calendar has it in every project, but the system project has none. */
export function useHasProjectCalendar(isSystem: boolean): boolean {
  const { allowed } = useAllowedFeatures();
  return allowed.has('kalender') && !isSystem;
}

/** One range of the own calendar (`null`) or of a project; null: there is no such project. */
const feedQuery = (feed: string | null, query: { from: string; to: string }) => ({
  // Only `['monitor', …]` is written to the device (`monitorCache`), so this is not.
  queryKey: ['calendar', feed, query.from, query.to],
  queryFn: async () => {
    const { calendar } = getContractsClient();
    const res =
      feed === null
        ? await calendar.get({ query })
        : await calendar.project({ params: { groupId: feed }, query });
    // Unknown and foreign projects answer alike; asking again changes nothing.
    if (res.status === 404 && feed !== null) return null;
    if (res.status !== 200) throw new Error('Der Kalender konnte nicht geladen werden');
    return res.body;
  },
});

/** What is missing in these answers. */
const missing = (results: UseQueryResult<CalendarView | null>[]) => [
  ...new Set([
    ...(results.some((r) => r.data === null) ? [PROJECT_NOT_FOUND] : []),
    ...(results.some((r) => r.isError) ? ['Der Kalender konnte nicht geladen werden.'] : []),
    ...results.flatMap((r) =>
      (r.data?.unavailable ?? []).map((source) => sourceText(source).unavailable)
    ),
  ]),
];

/** The time of the last load: coming back to the app loads again, and the day moves on. */
function useNow(refetch: () => Promise<unknown>) {
  // Kept, because unchanged data renders nothing: the day has to move on by itself.
  const [now, setNow] = useState(() => new Date());
  const reload = useCallback(() => {
    setNow(new Date());
    return refetch();
  }, [refetch]);
  const { refreshing, handleRefresh } = useReload(reload);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);
  return { now, refreshing, handleRefresh };
}

const dateLocaleOf = (locale: string | undefined) =>
  locale === 'de-AT' ? ('de-AT' as const) : ('de-DE' as const);

/** What is still to come in the own calendar (`null`) or a project's, within six weeks. */
export function useUpcomingEntries(groupId: string | null) {
  const { locale } = useAuth();
  const queryClient = useQueryClient();
  const { now } = useNow(
    useCallback(
      () => queryClient.refetchQueries({ queryKey: ['calendar', groupId], type: 'active' }),
      [queryClient, groupId]
    )
  );
  const today = berlinDay(now);
  const result = useQuery(
    feedQuery(groupId, { from: today, to: addDays(today, CALENDAR_MAX_DAYS) })
  );
  return {
    entries: upcomingEntries(result.data?.entries ?? [], now),
    today,
    notices: missing([result]),
    isPending: result.isPending,
    dateLocale: dateLocaleOf(locale),
  };
}

/** What began in the own calendar within the last weeks, but for what has a list of its own. */
export function useRecentEntries(enabled: boolean) {
  const hidden = useCalendarChoiceStore((s) => s.hidden);
  const now = new Date();
  const today = berlinDay(now);
  const { data, isError, isLoading, refetch } = useQuery({
    ...feedQuery(null, { from: addDays(today, 1 - RECENT_DAYS), to: addDays(today, 1) }),
    enabled,
  });
  const reload = useCallback(() => (enabled ? refetch() : Promise.resolve()), [enabled, refetch]);
  const entries = enabled ? (data?.entries ?? []) : [];
  return {
    entries: shownEntries({
      entries: entries.filter(
        ({ source, allDay, start }) =>
          source !== 'recording' &&
          source !== 'poll' &&
          (allDay ? start <= today : Date.parse(start) <= now.getTime())
      ),
      projects: [],
      groups: [],
      hidden,
    }),
    isError: isError || (enabled && (data?.unavailable.length ?? 0) > 0),
    isLoading,
    refetch: reload,
  };
}

/**
 * The month of the chosen day in the own calendar, or with `groupId` (slug or uuid) in the one
 * of a project; in the current month also six weeks ahead. `notices` names what is missing:
 * with one, or while pending, never say there is nothing.
 */
export function useCalendar(groupId: string | null) {
  const { locale } = useAuth();
  const queryClient = useQueryClient();
  const { now, refreshing, handleRefresh } = useNow(
    useCallback(() => {
      if (groupId !== null) {
        return queryClient.refetchQueries({ queryKey: ['calendar', groupId], type: 'active' });
      }
      // The own calendar's page also shows projects and names the own calendars.
      void queryClient.refetchQueries({ queryKey: ['own-calendars'], type: 'active' });
      return queryClient.refetchQueries({ queryKey: ['calendar'], type: 'active' });
    }, [queryClient, groupId])
  );
  const today = berlinDay(now);
  // Without a choice the selected day is today, and moves with it.
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = chosen ?? today;
  const month = monthOf(selected);
  const weeks = monthWeeks(month);
  const days = weeks.flat();
  const grid = { from: days[0] ?? selected, to: spanEnd(days) };
  const ranges =
    month === monthOf(today)
      ? [grid, { from: today, to: addDays(today, CALENDAR_MAX_DAYS) }]
      : [grid];
  // Which calendars are on screen is chosen for the own calendar only; a project has one.
  const isOwn = groupId === null;
  const hidden = useCalendarChoiceStore((s) => s.hidden);
  const ticked = useCalendarChoiceStore((s) => s.projects);
  const setShown = useCalendarChoiceStore((s) => s.setShown);
  const ownCalendars = useQuery({
    queryKey: ['own-calendars'],
    enabled: isOwn,
    queryFn: async () => {
      const res = await getContractsClient().calendar.calendars.list();
      if (res.status !== 200) throw new Error('Kalender konnten nicht geladen werden');
      return res.body.calendars;
    },
  });
  const userGroups = useUserGroups({ enabled: isOwn });
  const projects = isOwn
    ? (userGroups.data ?? [])
        .filter((group) => !group.is_system && !group.archived_at)
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    : [];
  const tickedProjects = projects.filter((project) => ticked.includes(project.id));
  const feeds = [groupId, ...tickedProjects.map((project) => project.id)];
  const answers = useQueries({
    queries: feeds.flatMap((feed) => ranges.map((range) => feedQuery(feed, range))),
  });
  const answersOf = (index: number) =>
    answers.slice(index * ranges.length, (index + 1) * ranges.length);
  const entriesOf = (index: number) =>
    mergeEntries(
      answersOf(index)[0]?.data?.entries ?? [],
      answersOf(index)[1]?.data?.entries ?? []
    );
  const main = answersOf(0);
  const views = main.flatMap((r) => r.data ?? []);
  const unavailable = [...new Set(views.flatMap((v) => v.unavailable))];
  const view: Pick<CalendarView, 'unavailable' | 'connected' | 'subscriptions'> | null = views[0]
    ? { ...views[0], unavailable }
    : null;
  const groups = calendarGroups({
    view,
    own: ownCalendars.data ?? [],
    projects,
    hidden: isOwn ? hidden : [],
    ticked,
  });
  /** What is missing of one feed, said with the project's name if it is one. */
  const noticesOf = (index: number, project: string | null) => {
    const texts = missing(answersOf(index));
    return texts.map((text) => (project === null ? text : `${project}: ${text}`));
  };
  const isWaitingForProjects = isOwn && ticked.length > 0;
  return {
    entries: shownEntries({
      entries: entriesOf(0),
      projects: tickedProjects.map((project, i) => ({
        id: project.id,
        entries: entriesOf(i + 1),
      })),
      groups,
      hidden: isOwn ? hidden : [],
    }),
    /** What can be ticked; empty on a project's calendar. */
    groups: isOwn ? groups : [],
    setShown,
    today,
    selected,
    select: (day: string) => setChosen(day === today ? null : day),
    month,
    weeks,
    notices: [
      ...new Set([
        ...noticesOf(0, null),
        ...tickedProjects.flatMap((project, i) => noticesOf(i + 1, project.name)),
        ...(ownCalendars.isError ? ['Deine eigenen Kalender konnten nicht geladen werden.'] : []),
        ...(isWaitingForProjects && userGroups.isError
          ? ['Deine Projekte konnten nicht geladen werden. Ihre Termine fehlen hier.']
          : []),
      ]),
    ],
    isPending:
      answers.some((r) => r.isPending) ||
      (isOwn && ownCalendars.isPending) ||
      (isWaitingForProjects && userGroups.isPending),
    dateLocale: dateLocaleOf(locale),
    refreshing,
    handleRefresh,
  };
}
