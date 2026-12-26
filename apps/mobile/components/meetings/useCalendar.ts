import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { useAuthStore } from '@gruenerator/shared/stores';
import { berlinDay, upcomingEntries } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';

import { sourceText } from './CalendarEntryRow';
import { useReload } from './OverviewList';

export const PROJECT_NOT_FOUND = 'Projekt nicht gefunden.';

/** The longest range the server answers. */
const DAYS = 42;

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The calendar is for instance admins so far, and the system project has none. */
export function useHasProjectCalendar(isSystem: boolean): boolean {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return isAdmin && !isSystem;
}

/**
 * What is still to come in the own calendar, or with `groupId` (slug or uuid) in the one
 * of a project. `notices` names what is missing: with one, never say there is nothing.
 */
export function useCalendar(groupId: string | null) {
  const { locale } = useAuth();
  // Kept, because unchanged data renders nothing: the day has to move on by itself.
  const [now, setNow] = useState(() => new Date());
  const from = berlinDay(now);
  // Only `['monitor', …]` is written to the device (`monitorCache`), so this is not.
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['calendar', groupId, from],
    queryFn: async () => {
      const { calendar } = getContractsClient();
      const query = { from, to: addDays(from, DAYS) };
      const res =
        groupId === null
          ? await calendar.get({ query })
          : await calendar.project({ params: { groupId }, query });
      // Unknown and foreign projects answer alike; asking again changes nothing.
      if (res.status === 404 && groupId !== null) return null;
      if (res.status !== 200) throw new Error('Der Kalender konnte nicht geladen werden');
      return res.body;
    },
  });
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

  return {
    entries: upcomingEntries(data?.entries ?? [], now),
    from,
    notices: [
      ...(data === null ? [PROJECT_NOT_FOUND] : []),
      ...(isError ? ['Der Kalender konnte nicht geladen werden.'] : []),
      ...new Set((data?.unavailable ?? []).map((source) => sourceText(source).unavailable)),
    ],
    isPending,
    dateLocale: locale === 'de-AT' ? ('de-AT' as const) : ('de-DE' as const),
    refreshing,
    handleRefresh,
  };
}
