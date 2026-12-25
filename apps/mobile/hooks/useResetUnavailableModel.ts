import { AUTO_MODEL_ID, useAgentStore, visibleComposerModels } from '@gruenerator/chat';
import { useEffect } from 'react';

import { useEnabledModelIds } from './useEnabledModelIds';

/**
 * Eine Wahl, die die geladenen Modell-Einstellungen nicht mehr anbieten (etwa
 * Speed, das die Person im Web abgeschaltet hat), fällt auf `auto` zurück —
 * wie im Web (`AnimalModelPicker`). Ohne das zeigte das Action Sheet
 * „Ausgewogen“, die Laufzeit schickte aber weiter die alte Lane aus dem Store.
 * Solange die Einstellungen nicht geladen sind, bleibt die Wahl stehen.
 */
export function useResetUnavailableModel(): void {
  const enabledModelIds = useEnabledModelIds();
  const selectedModel = useAgentStore((s) => s.selectedModel);
  const setSelectedModel = useAgentStore((s) => s.setSelectedModel);

  useEffect(() => {
    if (!enabledModelIds || selectedModel === AUTO_MODEL_ID) return;
    const visible = visibleComposerModels(enabledModelIds).some((m) => m.id === selectedModel);
    if (!visible) setSelectedModel(AUTO_MODEL_ID);
  }, [enabledModelIds, selectedModel, setSelectedModel]);
}
