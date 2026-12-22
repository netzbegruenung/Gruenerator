import {
  type AdminContentSyncHealthResponse,
  type AdminContentSyncRunsQuery,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const HEALTH_KEY = ['admin-content-sync-health'] as const;
const RUNS_KEY = ['admin-content-sync-runs'] as const;
const SETTINGS_KEY = ['admin-content-sync-settings'] as const;

export function useContentSyncHealth() {
  return useQuery<AdminContentSyncHealthResponse>({
    queryKey: HEALTH_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminContentSync.getHealth();
      if (result.status !== 200) throw new Error('Auffälligkeiten konnten nicht geladen werden.');
      return result.body;
    },
    staleTime: 30_000,
  });
}

export type ContentSyncRunTarget = Pick<AdminContentSyncRunsQuery, 'sourceId' | 'landesverband'>;

export function useContentSyncRuns(target: ContentSyncRunTarget | null) {
  return useInfiniteQuery({
    queryKey: [...RUNS_KEY, target?.sourceId ?? null, target?.landesverband ?? null],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await getContractsClient().adminContentSync.listRuns({
        query: { ...target, ...(pageParam ? { before: pageParam } : {}) },
      });
      if (result.status !== 200) throw new Error('Sync-Läufe konnten nicht geladen werden.');
      return result.body;
    },
    getNextPageParam: (page) =>
      page.hasMore ? (page.runs[page.runs.length - 1]?.startedAt ?? null) : null,
    staleTime: 30_000,
  });
}

export function useContentSyncSettings() {
  return useQuery<boolean>({
    queryKey: SETTINGS_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminContentSync.getSettings();
      if (result.status !== 200) throw new Error('Einstellungen konnten nicht geladen werden.');
      return result.body.emailEnabled;
    },
  });
}

export function useSetContentSyncEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (emailEnabled: boolean) => {
      const result = await getContractsClient().adminContentSync.updateSettings({
        body: { emailEnabled },
      });
      if (result.status !== 200) throw new Error('Einstellung konnte nicht gespeichert werden.');
      return result.body.emailEnabled;
    },
    onSuccess: (emailEnabled) => qc.setQueryData(SETTINGS_KEY, emailEnabled),
  });
}
