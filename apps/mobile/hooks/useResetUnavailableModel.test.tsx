/* `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { type create } from 'zustand';

import { readAdapterConfig } from './useMobileChatRuntime';
import { useResetUnavailableModel } from './useResetUnavailableModel';

// The real store and lists from packages/chat, without the package barrel
// (it pulls in ESM-only assistant-stream).
jest.mock('@gruenerator/chat', () => {
  const { create: createStore } = jest.requireActual<{ create: typeof create }>('zustand');
  const controls = jest.requireActual<Record<string, unknown>>(
    '../../../packages/chat/src/lib/composerControls'
  );
  const animals = jest.requireActual<Record<string, unknown>>(
    '../../../packages/chat/src/lib/modelAnimals/animals'
  );
  const useAgentStore = createStore<{
    selectedModel: string;
    selectedModelSource: string;
    setSelectedModel: (m: string) => void;
  }>((set) => ({
    selectedModel: 'auto',
    selectedModelSource: 'auto',
    setSelectedModel: (m) => set({ selectedModel: m, selectedModelSource: 'user' }),
  }));
  return { ...controls, ...animals, AUTO_MODEL_ID: 'auto', useAgentStore };
});
jest.mock('@assistant-ui/react-native', () => ({ useLocalRuntime: () => null }));

let mockEnabled: ReadonlySet<string> | null = null;
jest.mock('./useEnabledModelIds', () => ({ useEnabledModelIds: () => mockEnabled }));

const chat = jest.requireMock<{
  useAgentStore: {
    getState: () => { selectedModel: string; setSelectedModel: (m: string) => void };
  };
  visibleModelAnimals: (ids: ReadonlySet<string>) => readonly { name: string; modelId: string }[];
  visibleComposerModels: (ids: ReadonlySet<string> | null) => readonly { id: string }[];
  animalForModel: (
    choices: readonly { name: string; modelId: string }[],
    selected: string
  ) => { name: string };
}>('@gruenerator/chat');

/** What the action sheet shows for the current choice. */
const label = () => {
  const ids = new Set(chat.visibleComposerModels(mockEnabled).map((m) => m.id));
  return chat.animalForModel(
    chat.visibleModelAnimals(ids),
    chat.useAgentStore.getState().selectedModel
  ).name;
};

describe('useResetUnavailableModel', () => {
  beforeEach(() => {
    mockEnabled = null;
    chat.useAgentStore.getState().setSelectedModel('gruenerator-speed');
  });

  it('keeps the choice while the preferences are not loaded', async () => {
    await renderHook(() => useResetUnavailableModel());
    expect(readAdapterConfig().modelId).toBe('gruenerator-speed');
  });

  it('sends and shows Ausgewogen once loaded preferences switch Speed off', async () => {
    mockEnabled = new Set(['gruenerator-speed', 'gruenerator-small']);
    const { rerender } = await renderHook(() => useResetUnavailableModel());
    expect(readAdapterConfig().modelId).toBe('gruenerator-speed');
    expect(label()).toBe('Speed');

    mockEnabled = new Set(['gruenerator-small']);
    await rerender({});

    expect(label()).toBe('Ausgewogen');
    expect(readAdapterConfig().modelId).toBe('auto');
  });
});
