import {
  animalForModel,
  reasoningForModel,
  useAgentStore,
  visibleComposerModels,
  visibleModelAnimals,
} from '@gruenerator/chat';
import { useMemo } from 'react';

import { useEnabledModelIds } from './useEnabledModelIds';
import { useReasoningSettings } from './useReasoningSettings';

/**
 * The chosen model and its „Nachdenken“ level, for the composer's model button
 * and sheet. `reasoning` is `null` until the settings are loaded, which starts
 * with `loadReasoning`.
 */
export function useModelChoice(loadReasoning: boolean) {
  const selectedModel = useAgentStore((s) => s.selectedModel);
  const setSelectedModel = useAgentStore((s) => s.setSelectedModel);
  const enabledModelIds = useEnabledModelIds();
  const animals = useMemo(
    () =>
      visibleModelAnimals(new Set<string>(visibleComposerModels(enabledModelIds).map((m) => m.id))),
    [enabledModelIds]
  );
  const active = animalForModel(animals, selectedModel);
  const { settings, save } = useReasoningSettings(loadReasoning);
  return {
    animals,
    active,
    setSelectedModel,
    reasoning: settings && reasoningForModel(active.modelId, settings),
    saveReasoning: save,
  };
}
