import { type NotificationLevel } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const PREFERENCES_KEY = ['notifications', 'preferences'] as const;

type Preset = Exclude<NotificationLevel, 'custom'>;

/**
 * „Wie viel wir melden": the account-wide preset behind the bell and the
 * e-mails, the same one the web dialog sets. `custom` means the person tuned
 * single types on the web; choosing a preset here overwrites that, as there.
 */
export function useNotificationLevel() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: async () => {
      const res = await getContractsClient().notifications.getPreferences();
      if (res.status !== 200) throw new Error(`Preferences failed (HTTP ${res.status})`);
      return res.body.level;
    },
  });

  const mutation = useMutation({
    mutationFn: async (level: Preset) => {
      const res = await getContractsClient().notifications.setPreferenceLevel({ body: { level } });
      if (res.status !== 200) throw new Error(`Level failed (HTTP ${res.status})`);
      return res.body.level;
    },
    onSuccess: (level) => queryClient.setQueryData(PREFERENCES_KEY, level),
  });

  return {
    level: (mutation.isPending ? mutation.variables : query.data) ?? null,
    isError: query.isError,
    setLevel: mutation.mutate,
  };
}
