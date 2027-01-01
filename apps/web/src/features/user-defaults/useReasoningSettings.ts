import { type ReasoningSettings } from '@gruenerator/chat';
import { toast } from '@gruenerator/ui';
import { useMemo } from 'react';

import { useSetUserDefault, useUserDefault } from './userDefaultsQueries';

/**
 * „Nachdenken“ je Modell, für den Wähler im Chat und Einstellungen → KI-Modelle.
 * `null`, solange nichts geladen ist: geschrieben wird immer die ganze Karte,
 * ein Klick davor würde die Stufen der anderen Modelle löschen.
 */
export function useReasoningSettings(): ReasoningSettings | null {
  const { value: reasoning, isLoaded } = useUserDefault<'chat', 'reasoning'>('chat', 'reasoning');
  const { value: tierModels } = useUserDefault<'chat', 'tierModels'>('chat', 'tierModels');
  const { mutate } = useSetUserDefault<'chat', 'reasoning'>();

  return useMemo(() => {
    if (!isLoaded) return null;
    return {
      reasoning: reasoning ?? {},
      tierModels: tierModels ?? {},
      save: (key, value) =>
        mutate(
          { generator: 'chat', key: 'reasoning', value: { ...reasoning, [key]: value } },
          {
            onError: () =>
              toast.error('Die Einstellung zum Nachdenken konnte nicht gespeichert werden.'),
          }
        ),
    };
  }, [isLoaded, reasoning, tierModels, mutate]);
}
