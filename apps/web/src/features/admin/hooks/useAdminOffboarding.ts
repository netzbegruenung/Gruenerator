import {
  type OffboardingPreview,
  type OffboardingRun,
  type OffboardingStatus,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const STATUS_KEY = ['admin-offboarding-status'] as const;
const PREVIEW_KEY = ['admin-offboarding-preview'] as const;
const RUNS_KEY = ['admin-offboarding-runs'] as const;

function messageOf(body: unknown, fallback: string): string {
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : fallback;
}

export function useOffboardingStatus() {
  return useQuery<OffboardingStatus>({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminOffboarding.getStatus();
      if (result.status !== 200) throw new Error('Status konnte nicht geladen werden.');
      return result.body;
    },
  });
}

/** Läuft erst auf Knopfdruck: sie fragt die ganze Liste bei der Grüne-API ab. */
export function useOffboardingPreview() {
  return useQuery<OffboardingPreview>({
    queryKey: PREVIEW_KEY,
    enabled: false,
    queryFn: async () => {
      const result = await getContractsClient().adminOffboarding.getPreview();
      if (result.status !== 200) {
        throw new Error(messageOf(result.body, 'Die Vorschau konnte nicht geladen werden.'));
      }
      return result.body;
    },
  });
}

export function useOffboardingRuns() {
  return useQuery<OffboardingRun[]>({
    queryKey: RUNS_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminOffboarding.listRuns();
      if (result.status !== 200) throw new Error('Die Läufe konnten nicht geladen werden.');
      return result.body.runs;
    },
    // Solange ein Lauf läuft, nachsehen, bis er fertig ist.
    refetchInterval: (query) =>
      query.state.data?.some((run) => run.status === 'running') ? 5_000 : false,
  });
}

export function useStartOffboardingRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await getContractsClient().adminOffboarding.startRun();
      if (result.status !== 202) {
        throw new Error(messageOf(result.body, 'Der Lauf konnte nicht gestartet werden.'));
      }
      return result.body;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: RUNS_KEY });
      qc.removeQueries({ queryKey: PREVIEW_KEY });
    },
  });
}
