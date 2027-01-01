import { type SavedModelSettings } from '@gruenerator/chat';
import { type ReasoningPreference } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

const KEY = ['chat-reasoning-settings'] as const;

async function fetchSettings(): Promise<SavedModelSettings> {
  const res = await getContractsClient().userProfile.getUserDefaults();
  if (res.status !== 200) throw new Error('Einstellungen konnten nicht geladen werden.');
  // `user_defaults` ist auf dem Draht ein offener Blob; die Form kennt der Leser.
  const chat = (res.body.userDefaults?.chat ?? {}) as Partial<SavedModelSettings>;
  return { reasoning: chat.reasoning ?? {}, tierModels: chat.tierModels ?? {} };
}

/**
 * „Nachdenken“ je Modell, dieselbe Einstellung wie im Web. `settings` ist `null`,
 * solange nichts geladen ist: geschrieben wird immer die ganze Karte, ein Tipp
 * davor würde die Stufen der anderen Modelle löschen.
 */
export function useReasoningSettings(visible: boolean) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: fetchSettings,
    staleTime: 60_000,
    enabled: visible,
  });

  const { mutate } = useMutation({
    mutationFn: async (reasoning: SavedModelSettings['reasoning']) => {
      const res = await getContractsClient().userProfile.updateUserDefaults({
        body: { generator: 'chat', key: 'reasoning', value: reasoning },
      });
      if (res.status !== 200) throw new Error('Nachdenken wurde nicht gespeichert.');
    },
    onMutate: async (reasoning) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<SavedModelSettings>(KEY);
      queryClient.setQueryData<SavedModelSettings>(KEY, (s) => s && { ...s, reasoning });
      return { previous };
    },
    onError: (_error, _reasoning, context) => {
      queryClient.setQueryData(KEY, context?.previous);
      Alert.alert('Fehler', 'Die Einstellung zum Nachdenken konnte nicht gespeichert werden.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  return {
    settings: data ?? null,
    save: (key: string, value: ReasoningPreference) => {
      if (data) mutate({ ...data.reasoning, [key]: value });
    },
  };
}
