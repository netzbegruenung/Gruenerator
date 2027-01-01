'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createStore, type StoreApi } from 'zustand';

import { AUTO_MODEL_ID, type SelectedModel } from '../lib/resolveAutoModel';

import type { SearchMode, ThreadMode } from '../stores/chatStore';
import type { RoleRef } from '@gruenerator/contracts';

export interface ChatSurfaceState {
  selectedAgentId: string | null;
  threadMode: ThreadMode;
  searchMode: SearchMode;
  /**
   * Nie `null`: ein Wert, den der Modellwähler nicht kennt, fiel dort auf den
   * ERSTEN Katalogeintrag zurück („Klein") und wurde per Effekt auch noch in den
   * Store geschrieben — jede Editor-Seitenleiste startete damit bei jedem Reload
   * auf Klein statt auf Automatisch. `AUTO_MODEL_ID` ist die Vorgabe überall,
   * genau wie im Hauptchat (dort über den nicht persistierten Store-Startwert).
   */
  selectedModel: SelectedModel;
  /**
   * 'user' = ausdrückliche Wahl im Wähler dieser Surface (DE-Modellkosten-Regel,
   * Vertragsfeld `modelSelectionSource`); 'restored' = aus Defaults übernommen.
   */
  selectedModelSource: 'user' | 'restored';
  selectedNotebookId: string;
  customSystemPrompt: string | null;
  customRoleName: string | null;
  customRoleRef: RoleRef | null;

  setSelectedAgent: (agentId: string | null) => void;
  setThreadMode: (mode: ThreadMode) => void;
  setSearchMode: (mode: SearchMode) => void;
  setSelectedModel: (model: SelectedModel) => void;
  setSelectedNotebook: (id: string) => void;
  setCustomSystemPrompt: (prompt: string | null) => void;
  setCustomRoleName: (name: string | null) => void;
  setCustomRoleRef: (ref: RoleRef | null) => void;
}

export type ChatSurfaceStore = StoreApi<ChatSurfaceState>;

interface ChatSurfaceContextValue {
  scope: 'surface';
  store: ChatSurfaceStore;
  customEnabledToolsOverlay: Record<string, boolean>;
}

const ChatSurfaceContext = createContext<ChatSurfaceContextValue | null>(null);

export type ChatSurfaceDefaults = Partial<
  Pick<
    ChatSurfaceState,
    | 'selectedAgentId'
    | 'threadMode'
    | 'searchMode'
    | 'selectedModel'
    | 'selectedNotebookId'
    | 'customSystemPrompt'
    | 'customRoleName'
    | 'customRoleRef'
  >
>;

interface ChatSurfaceProviderProps {
  /**
   * Optional pre-created store. When provided, defaults are ignored — the
   * caller owns the store and can read it imperatively (e.g. inside an
   * adapter's getConfig callback) while components in the tree see the same
   * instance.
   */
  store?: ChatSurfaceStore;
  defaults?: ChatSurfaceDefaults;
  customEnabledToolsOverlay?: Record<string, boolean>;
  children: ReactNode;
}

export function createChatSurfaceStore(defaults?: ChatSurfaceDefaults): ChatSurfaceStore {
  return createStore<ChatSurfaceState>((set) => ({
    selectedAgentId: defaults?.selectedAgentId ?? null,
    threadMode: defaults?.threadMode ?? 'chat',
    searchMode: defaults?.searchMode ?? 'web',
    selectedModel: defaults?.selectedModel ?? AUTO_MODEL_ID,
    selectedModelSource: 'restored',
    selectedNotebookId: defaults?.selectedNotebookId ?? 'gruenerator-notebook',
    customSystemPrompt: defaults?.customSystemPrompt ?? null,
    customRoleName: defaults?.customRoleName ?? null,
    customRoleRef: defaults?.customRoleRef ?? null,

    setSelectedAgent: (agentId) => set({ selectedAgentId: agentId }),
    setThreadMode: (mode) => set({ threadMode: mode }),
    setSearchMode: (mode) => set({ searchMode: mode }),
    setSelectedModel: (model) => set({ selectedModel: model, selectedModelSource: 'user' }),
    setSelectedNotebook: (id) => set({ selectedNotebookId: id }),
    setCustomSystemPrompt: (prompt) => set({ customSystemPrompt: prompt }),
    setCustomRoleName: (name) => set({ customRoleName: name }),
    setCustomRoleRef: (ref) => set({ customRoleRef: ref }),
  }));
}

export function ChatSurfaceProvider({
  store: externalStore,
  defaults,
  customEnabledToolsOverlay,
  children,
}: ChatSurfaceProviderProps) {
  // Defaults captured on first render only; subsequent changes are ignored
  // so the surface state isn't reset by re-renders.
  const internalStore = useMemo<ChatSurfaceStore>(
    () => createChatSurfaceStore(defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const store = externalStore ?? internalStore;

  const value = useMemo<ChatSurfaceContextValue>(
    () => ({
      scope: 'surface',
      store,
      customEnabledToolsOverlay: customEnabledToolsOverlay ?? {},
    }),
    [store, customEnabledToolsOverlay]
  );

  return <ChatSurfaceContext.Provider value={value}>{children}</ChatSurfaceContext.Provider>;
}

export function useChatSurfaceContext(): ChatSurfaceContextValue | null {
  return useContext(ChatSurfaceContext);
}
