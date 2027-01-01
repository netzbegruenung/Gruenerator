import { enabledModelIdsFromPreferences } from '@gruenerator/chat';
import { type TextModelId } from '@gruenerator/shared/models';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  fetchModelPreferences,
  updateModelPreference,
} from '../../../hooks/useModelPreferencesTyped';

interface ModelPreference {
  enabled: boolean;
}

interface ModelPreferencesResponse {
  success: boolean;
  preferences: Record<string, ModelPreference>;
  defaults: Record<string, ModelPreference>;
  available?: TextModelId[];
}

const QUERY_KEY = ['model-preferences'];

export interface UseModelPreferencesOptions {
  enabled?: boolean;
}

export function useModelPreferences(options: UseModelPreferencesOptions = {}) {
  const { enabled = true } = options;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      return fetchModelPreferences() as Promise<ModelPreferencesResponse>;
    },
    staleTime: 60_000,
    enabled,
  });

  const mutation = useMutation({
    mutationFn: async ({ modelId, enabled }: { modelId: TextModelId; enabled: boolean }) => {
      return updateModelPreference(modelId, enabled) as Promise<ModelPreferencesResponse>;
    },
    onMutate: async ({ modelId, enabled }) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      const previous = queryClient.getQueryData<ModelPreferencesResponse>(QUERY_KEY);

      if (previous) {
        const updated: ModelPreferencesResponse = {
          ...previous,
          preferences: {
            ...previous.preferences,
            [modelId]: { enabled },
          },
        };
        queryClient.setQueryData(QUERY_KEY, updated);
      }

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const preferences = useMemo(() => query.data?.preferences ?? {}, [query.data]);

  const enabledModelIds = useMemo(
    () => (query.data ? enabledModelIdsFromPreferences(preferences) : null),
    [preferences, query.data]
  );

  // Ältere Server schicken `available` nicht: dann gilt, was eingeschaltet ist.
  const available = useMemo(
    () =>
      new Set<TextModelId>(query.data?.available ?? (enabledModelIds ? [...enabledModelIds] : [])),
    [query.data, enabledModelIds]
  );

  return {
    preferences,
    available,
    defaults: query.data?.defaults ?? {},
    enabledModelIds,
    isLoading: query.isLoading,
    toggleModel: (modelId: TextModelId, enabled: boolean) =>
      mutation.mutateAsync({ modelId, enabled }),
    isSaving: mutation.isPending,
  };
}
