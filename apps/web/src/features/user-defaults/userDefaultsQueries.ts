import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import apiClient from '../../components/utils/apiClient';
import { useAuthStore } from '../../stores/authStore';

import {
  type UserDefaultsBlob,
  type UserDefaultsGenerator,
  type UserDefaultsKey,
  type UserDefaultsValue,
} from './userDefaultsSchema';

export type {
  UserDefaultsBlob,
  UserDefaultsGenerator,
  UserDefaultsKey,
  UserDefaultsValue,
} from './userDefaultsSchema';

export const USER_DEFAULTS_QUERY_KEY = ['user-defaults'] as const;

/** Query-Payload: der user-defaults-Blob plus serverseitige Konto-Flags. */
export interface UserDefaultsQueryData {
  userDefaults: UserDefaultsBlob;
  /**
   * Serverseitig ermittelte DE-Modellkosten-Regel (Plan
   * 2026-12-15-de-modellkosten.md) — autoritativ für den clientseitigen
   * Ultra-One-Shot-Reset, unabhängig von der UI-Locale.
   */
  modelCostRestricted?: boolean;
}

/** Shared by the hook and the Personalisierung tab's preload. */
export const userDefaultsQuery = {
  queryKey: USER_DEFAULTS_QUERY_KEY,
  queryFn: async (): Promise<UserDefaultsQueryData> => {
    const response = await apiClient.get<{
      userDefaults?: UserDefaultsBlob;
      modelCostRestricted?: boolean;
    }>('/auth/profile/user-defaults', { skipAuthRedirect: true });
    return {
      userDefaults: response.data.userDefaults ?? {},
      modelCostRestricted: response.data.modelCostRestricted,
    };
  },
  staleTime: 5 * 60 * 1000,
};

export function useUserDefaultsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return useQuery({ ...userDefaultsQuery, enabled: isAuthenticated });
}

export function useUserDefault<G extends UserDefaultsGenerator, K extends UserDefaultsKey<G>>(
  generator: G,
  key: K
) {
  const query = useUserDefaultsQuery();
  // Indexing query.data?.userDefaults?.[generator] distributes UserDefaultsBlob
  // over the generator union, so K (valid only for this G) can't index the
  // result directly. Narrow the bucket to a string-indexable record at the
  // boundary, then re-assert the precise value type — K is a string by construction.
  const bucket = query.data?.userDefaults?.[generator] as Record<string, unknown> | undefined;
  const value = bucket?.[key] as UserDefaultsValue<G, K> | undefined;
  return {
    value,
    /** Daten liegen vor — auch dann noch, wenn ein späteres Nachladen scheitert. */
    isLoaded: query.data !== undefined,
    isError: query.isError,
    isFetching: query.isFetching,
  };
}

interface SetUserDefaultVariables<G extends UserDefaultsGenerator, K extends UserDefaultsKey<G>> {
  generator: G;
  key: K;
  value: UserDefaultsValue<G, K>;
}

export function useSetUserDefault<G extends UserDefaultsGenerator, K extends UserDefaultsKey<G>>() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ generator, key, value }: SetUserDefaultVariables<G, K>) => {
      const res = await getContractsClient().userProfile.updateUserDefaults({
        body: { generator, key, value },
      });
      if (res.status !== 200) {
        throw new ApiError(res.status, `Failed to save user default (HTTP ${res.status})`);
      }
    },
    onMutate: async ({ generator, key, value }) => {
      await queryClient.cancelQueries({ queryKey: USER_DEFAULTS_QUERY_KEY });
      const previous = queryClient.getQueryData<UserDefaultsQueryData>(USER_DEFAULTS_QUERY_KEY);
      queryClient.setQueryData<UserDefaultsQueryData>(USER_DEFAULTS_QUERY_KEY, (current) => {
        // The cache holds the whole query payload: the blob under `userDefaults` plus the
        // server-side account flags (modelCostRestricted) — keep both, update only the blob.
        const next: UserDefaultsQueryData = {
          ...(current ?? {}),
          userDefaults: { ...(current?.userDefaults ?? {}) },
        };
        const generatorBlob = { ...(next.userDefaults[generator] ?? {}) } as Record<
          string,
          unknown
        >;
        generatorBlob[key as string] = value;
        next.userDefaults[generator] = generatorBlob as UserDefaultsBlob[G];
        return next;
      });
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(USER_DEFAULTS_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: USER_DEFAULTS_QUERY_KEY });
    },
  });
}
