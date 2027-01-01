/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { groupTaskBoardKey } from '@gruenerator/shared/groups';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect, type ReactNode } from 'react';

import ProjektScreen from '../app/(focused)/projekte/[id]';

const UUID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const SLUG = 'ortsverband-abcd23';

let mockId = SLUG;
const mockUseEffect = useEffect;
const mockProjectPage = jest.fn<(id: string) => void>();
const mockChats = jest.fn<(id: string) => void>();
const mockInstructions = jest.fn<(id: string | null) => void>();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  useRouter: () => ({ push: () => {}, setParams: () => {} }),
  useFocusEffect: (effect: () => void) => mockUseEffect(effect, [effect]),
}));
jest.mock('@gruenerator/shared/api', () => ({
  ...jest.requireActual<object>('@gruenerator/shared/api'),
  getContractsClient: jest.fn(),
}));
jest.mock('@gruenerator/shared/groups', () => ({
  ...jest.requireActual<object>('@gruenerator/shared/groups'),
  useSetGroupArchived: () => ({}),
  useGroupInstructions: (id: string | null) => {
    mockInstructions(id);
    return {};
  },
}));
jest.mock('@gruenerator/shared/stores', () => ({ useAuthStore: () => 'u1' }));
jest.mock('../hooks/useProjectPage', () => ({
  useProjectPage: (id: string) => {
    mockProjectPage(id);
    return { id, items: [], details: { isPending: true }, isPending: true };
  },
}));
jest.mock('../hooks/useProjectChats', () => ({
  useProjectChats: (id: string) => {
    mockChats(id);
    return {};
  },
}));
jest.mock('../hooks/useItemUsage', () => ({ useRecordItemUsage: () => {} }));
jest.mock('../hooks/useProjectNews', () => ({ useProjectNews: () => ({}) }));
jest.mock('../hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({}) }));
jest.mock('../hooks/useScheduledTasksEnabled', () => ({ useScheduledTasksEnabled: () => false }));
jest.mock('../components/meetings/useCalendar', () => ({
  PROJECT_NOT_FOUND: 'Projekt nicht gefunden.',
  useHasProjectCalendar: () => false,
}));
jest.mock('../components/projekte/ProjectScreen', () => ({
  ProjectScreen: ({ children }: { children: ReactNode }) => children,
}));
// Only the loading state is shown; the widgets would pull in the chat and the editors.
jest.mock('../components/common', () => ({
  SkeletonBar: () => null,
  SkeletonGroup: () => null,
  SkeletonRows: () => null,
}));
jest.mock('../components/projekte/ActivityRows', () => ({}));
jest.mock('../components/projekte/CalendarRows', () => ({}));
jest.mock('../components/projekte/ProjectChatComposer', () => ({}));
jest.mock('../components/projekte/ProjectList', () => ({}));
jest.mock('../components/projekte/TaskRows', () => ({}));
jest.mock('../components/projekte/WorkplaceStrip', () => ({}));

const resolveGroup = jest.fn<(request: unknown) => Promise<unknown>>();
let invalidate: jest.SpiedFunction<QueryClient['invalidateQueries']>;

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  invalidate = jest.spyOn(client, 'invalidateQueries');
  await render(
    <QueryClientProvider client={client}>
      <ProjektScreen />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockId = SLUG;
  resolveGroup.mockResolvedValue({ status: 200, body: { success: true, id: UUID } });
  (getContractsClient as jest.Mock).mockReturnValue({ groups: { resolveGroup } });
});

describe('the overview of a linked project', () => {
  it('resolves a slug before any project query sees it', async () => {
    await mount();
    await waitFor(() => expect(mockProjectPage).toHaveBeenCalledWith(UUID));
    expect(resolveGroup).toHaveBeenCalledWith({ params: { slugOrId: SLUG } });
    expect(mockChats).toHaveBeenCalledWith(UUID);
    expect(mockInstructions).toHaveBeenCalledWith(UUID);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupTaskBoardKey(UUID) });
    for (const query of [mockProjectPage, mockChats, mockInstructions]) {
      expect(query).not.toHaveBeenCalledWith(SLUG);
    }
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: groupTaskBoardKey(SLUG) });
  });

  it('takes an id as it is', async () => {
    mockId = UUID;
    await mount();
    expect(mockProjectPage).toHaveBeenCalledWith(UUID);
    expect(resolveGroup).not.toHaveBeenCalled();
  });

  it('says that there is no project behind a slug', async () => {
    resolveGroup.mockResolvedValue({ status: 404, body: {} });
    await mount();
    expect(await screen.findByText('Projekt nicht gefunden.')).toBeTruthy();
    expect(mockProjectPage).not.toHaveBeenCalled();
  });

  it('tries the slug again after a failure', async () => {
    resolveGroup.mockResolvedValueOnce({ status: 500, body: {} });
    await mount();
    await fireEvent.press(await screen.findByRole('button', { name: /Erneut versuchen/ }));
    await waitFor(() => expect(mockProjectPage).toHaveBeenCalledWith(UUID));
  });
});
