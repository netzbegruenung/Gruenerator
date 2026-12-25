import {
  type NotifChannelPreferences,
  type NotificationLevel,
  type notificationPreferencesResponseSchema,
} from '@gruenerator/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, getContractsClient } from '../api/index.js';

import type { z } from 'zod';

const PREFERENCES_KEY = ['notification-preferences'] as const;

type Preferences = z.infer<typeof notificationPreferencesResponseSchema>;

/** The account-wide level („Wie viel wir melden") and the channels per type. */
export function useNotificationPreferences() {
  return useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: async () => {
      const res = await getContractsClient().notifications.getPreferences();
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Failed to fetch notification preferences');
      }
      return res.body;
    },
    staleTime: 60_000,
  });
}

function usePreferencesMutation<TVariables>(
  send: (variables: TVariables) => Promise<Preferences>,
  patch: (data: Preferences, variables: TVariables) => Preferences
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: PREFERENCES_KEY });
      const previous = queryClient.getQueryData<Preferences>(PREFERENCES_KEY);
      if (previous) queryClient.setQueryData(PREFERENCES_KEY, patch(previous, variables));
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(PREFERENCES_KEY, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: PREFERENCES_KEY });
    },
  });
}

/** Overwrites every single channel setting, so `custom` ends with it. */
export function useApplyNotificationLevel() {
  return usePreferencesMutation(
    async (level: Exclude<NotificationLevel, 'custom'>) => {
      const res = await getContractsClient().notifications.setPreferenceLevel({ body: { level } });
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Failed to apply notification level');
      }
      return res.body;
    },
    (data, level) => ({ ...data, level })
  );
}

export function useUpdateNotificationChannels() {
  return usePreferencesMutation(
    async (body: { category: string; channels: Partial<NotifChannelPreferences> }) => {
      const res = await getContractsClient().notifications.updatePreferences({ body });
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Failed to update notification preferences');
      }
      return res.body;
    },
    (data, { category, channels }) => ({
      ...data,
      preferences: {
        ...data.preferences,
        [category]: {
          ...(data.preferences[category] ?? { email: false, push: false, in_app: false }),
          ...channels,
        },
      },
    })
  );
}
