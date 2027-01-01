'use client';

import { type ReasoningPreference } from '@gruenerator/contracts';
import { type TextModelId } from '@gruenerator/shared/models';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { type SavedModelSettings } from '../lib/reasoningLevels';

export interface ReasoningSettings extends SavedModelSettings {
  /** Speichert die Stufe eines Modells im Konto; `key` aus `reasoningForModel`. */
  save: (key: string, value: ReasoningPreference) => void;
}

export interface ModelPreferencesContextValue {
  enabledModelIds: ReadonlySet<TextModelId> | null;
  /** `null` (nicht geladen, nicht angemeldet) blendet „Nachdenken“ aus. */
  reasoningSettings: ReasoningSettings | null;
}

const ModelPreferencesContext = createContext<ModelPreferencesContextValue>({
  enabledModelIds: null,
  reasoningSettings: null,
});

interface ModelPreferencesProviderProps {
  children: ReactNode;
  enabledModelIds?: ReadonlySet<TextModelId> | null;
  reasoningSettings?: ReasoningSettings | null;
}

export function ModelPreferencesProvider({
  children,
  enabledModelIds = null,
  reasoningSettings = null,
}: ModelPreferencesProviderProps) {
  const value = useMemo<ModelPreferencesContextValue>(
    () => ({ enabledModelIds, reasoningSettings }),
    [enabledModelIds, reasoningSettings]
  );
  return (
    <ModelPreferencesContext.Provider value={value}>{children}</ModelPreferencesContext.Provider>
  );
}

export function useModelPreferencesContext(): ModelPreferencesContextValue {
  return useContext(ModelPreferencesContext);
}
