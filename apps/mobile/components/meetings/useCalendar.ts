import { CALENDAR_MAX_DAYS } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { useAuthStore } from '@gruenerator/shared/stores';
import { addDays, berlinDay } from '@gruenerator/shared/utils';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';

import { sourceText } from './CalendarEntryRow';
import { mergeEntries, monthOf, monthWeeks, spanEnd } from './monthDays';
import { useReload } from './OverviewList';

export const PROJECT_NOT_FOUND = 'Projekt nicht gefunden.';

/** The calendar is for instance admins so far, and the system project has none. */
export function useHasProjectCalendar(isSystem: boolean): boolean {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return isAdmin && !isSystem;
}

/**
 * The month of the chosen day in the own calendar, or with `groupId` (slug or uuid) in the one
 * of a project; in the current month also six weeks ahead. `notices` names what is missing:
 * with one, or while pending, never say there is nothing.
 */
export function useCalendar(groupId: string | null) {
  const { locale } = useAuth();
  // Kept, because unchanged data renders nothing: the day has to move on by itself.
  const [now, setNow] = useState(() => new Date());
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
  // Only `['monitor', …]` is written to the device (`monitorCache`), so this is not.
  const results = useQueries({
    queries: ranges.map((query) => ({
      queryKey: ['calendar', groupId, query.from, query.to],
      queryFn: async () => {
        const { calendar } = getContractsClient();
        const res =
          groupId === null
            ? await calendar.get({ query })
            : await calendar.project({ params: { groupId }, query });
        // Unknown and foreign projects answer alike; asking again changes nothing.
        if (res.status === 404 && groupId !== null) return null;
        if (res.status !== 200) throw new Error('Der Kalender konnte nicht geladen werden');
        return res.body;
      },
    })),
  });
  const queryClient = useQueryClient();
  const reload = useCallback(() => {
    setNow(new Date());
    return queryClient.refetchQueries({ queryKey: ['calendar', groupId], type: 'active' });
  }, [queryClient, groupId]);
  const { refreshing, handleRefresh } = useReload(reload);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  return {
    entries: mergeEntries(results[0]?.data?.entries ?? [], results[1]?.data?.entries ?? []),
    today,
    selected,
    select: (day: string) => setChosen(day === today ? null : day),
    month,
    weeks,
    notices: [
      ...(results.some((r) => r.data === null) ? [PROJECT_NOT_FOUND] : []),
      ...(results.some((r) => r.isError) ? ['Der Kalender konnte nicht geladen werden.'] : []),
      ...new Set(
        results.flatMap((r) =>
          (r.data?.unavailable ?? []).map((source) => sourceText(source).unavailable)
        )
      ),
    ],
    isPending: results.some((r) => r.isPending),
    dateLocale: locale === 'de-AT' ? ('de-AT' as const) : ('de-DE' as const),
    refreshing,
    handleRefresh,
  };
}
