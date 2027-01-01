/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { type Text as TextType } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import ProjektBereichScreen from '../app/(focused)/projekte/[id]/[bereich]';

const UUID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const SLUG = 'ortsverband-abcd23';

let mockId = SLUG;
let mockAdmin = true;
let mockPage: Record<string, unknown> = {};
const mockProjectPage = jest.fn<(id: string) => void>();

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
  return {
    Redirect: () => <Text>Zur Übersicht</Text>,
    useLocalSearchParams: () => ({ id: mockId, bereich: 'kalender' }),
    useRouter: () => ({ push: () => {} }),
    useFocusEffect: () => {},
  };
});
jest.mock('@gruenerator/shared/api', () => ({
  ...jest.requireActual<object>('@gruenerator/shared/api'),
  getContractsClient: jest.fn(),
}));
// The month grid's gesture asks for the UI runtime, which jest does not have.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('@gruenerator/shared/groups', () => ({
  ...jest.requireActual<object>('@gruenerator/shared/groups'),
  useUserGroups: () => ({ data: [], isPending: false, isError: false }),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: 'de-DE' }) }));
jest.mock('@gruenerator/shared/stores', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { id: 'u1', is_admin: mockAdmin } }),
}));
jest.mock('../hooks/useProjectPage', () => ({
  useProjectPage: (id: string) => {
    mockProjectPage(id);
    return mockPage;
  },
}));
jest.mock('../hooks/useProjectAddActions', () => ({
  useProjectAddActions: () => ({ run: () => {}, busy: false }),
}));
jest.mock('../hooks/useGroupContent', () => ({ useBearerToken: () => null }));
jest.mock('../hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({}) }));
jest.mock('../components/projekte/ProjectScreen', () => ({
  ProjectScreen: ({ children }: { children: ReactNode }) => children,
}));
// The other areas load the chat and the editors; none of them is shown here.
jest.mock('../components/common', () => ({ SkeletonRows: () => null }));
jest.mock('../components/projekte/ActivityRows', () => ({}));
jest.mock('../components/projekte/areas/MembersArea', () => ({}));
jest.mock('../components/projekte/AustauschFeed', () => ({}));
jest.mock('../components/projekte/GroupCommentsSheet', () => ({}));
jest.mock('../components/projekte/ProjectChatList', () => ({}));
jest.mock('../components/projekte/projectChatStart', () => ({}));
jest.mock('../components/projekte/ProjectCloudSourcesCard', () => ({}));
jest.mock('../components/projekte/ProjectKnowledgeList', () => ({}));
jest.mock('../components/projekte/ProjectLinks', () => ({}));
jest.mock('../components/projekte/ProjectList', () => ({}));
jest.mock('../components/projekte/ProjectRecipesCard', () => ({}));
jest.mock('../components/projekte/ProjectTasksCard', () => ({}));
jest.mock('../components/projekte/settings/RecipeSettings', () => ({}));
jest.mock('../components/projekte/shareInvite', () => ({}));

const resolveGroup = jest.fn<(request: unknown) => Promise<unknown>>();
const project = jest.fn<(request: unknown) => Promise<unknown>>();
const earlyAccess = jest.fn<() => Promise<unknown>>();
const refetch = jest.fn(async () => {});

const loaded = {
  group: { id: UUID },
  isSystem: false,
  items: [],
  details: { isError: false, error: null, refetch },
};
const failed = (status: number) => ({
  group: undefined,
  isSystem: false,
  items: [],
  details: { isError: true, error: { status }, refetch },
});

const NOT_FOUND = 'Projekt nicht gefunden.';
const FAILED = 'Das Projekt konnte nicht geladen werden.';
const EMPTY = 'Nichts geplant';

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <GestureHandlerRootView>
      <QueryClientProvider client={client}>
        <ProjektBereichScreen />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  // The list renders its cells on a timer, which has to happen inside `act`.
  jest.useFakeTimers();
  mockId = SLUG;
  mockAdmin = true;
  mockPage = loaded;
  resolveGroup.mockResolvedValue({ status: 200, body: { success: true, id: UUID } });
  project.mockResolvedValue({
    status: 200,
    body: { entries: [], unavailable: [], connected: null },
  });
  (getContractsClient as jest.Mock).mockReturnValue({
    groups: { resolveGroup },
    calendar: { project },
    earlyAccess: { list: earlyAccess },
  });
  earlyAccess.mockResolvedValue({ status: 200, body: { entries: [], offered: [] } });
});

afterEach(async () => {
  await act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

describe('the calendar area of a project', () => {
  it('resolves the slug of a link and loads the project under its id', async () => {
    await mount();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(resolveGroup).toHaveBeenCalledWith({ params: { slugOrId: SLUG } });
    expect(mockProjectPage).toHaveBeenLastCalledWith(UUID);
    expect(project).toHaveBeenCalledWith(expect.objectContaining({ params: { groupId: UUID } }));
  });

  it('takes an id as it is', async () => {
    mockId = UUID;
    await mount();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(resolveGroup).not.toHaveBeenCalled();
  });

  it('says that there is no project behind a slug', async () => {
    resolveGroup.mockResolvedValue({ status: 404, body: {} });
    await mount();
    expect(await screen.findByText(NOT_FOUND)).toBeTruthy();
    expect(mockProjectPage).not.toHaveBeenCalled();
  });

  it.each([403, 404])('says the same when the details answer %i', async (status) => {
    mockId = UUID;
    mockPage = failed(status);
    await mount();
    expect(await screen.findByText(NOT_FOUND)).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('tries the slug again after a failure', async () => {
    resolveGroup.mockResolvedValueOnce({ status: 500, body: {} });
    await mount();
    await fireEvent.press(await screen.findByRole('button', { name: /Erneut versuchen/ }));
    expect(await screen.findByText(EMPTY)).toBeTruthy();
  });

  it('offers the same when the project cannot be loaded', async () => {
    mockId = UUID;
    mockPage = failed(500);
    await mount();
    expect(await screen.findByText(FAILED)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /Erneut versuchen/ }));
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  it('waits for the project', async () => {
    mockId = UUID;
    mockPage = { ...loaded, group: undefined, isPending: true };
    await mount();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByText(NOT_FOUND)).toBeNull();
    expect(project).not.toHaveBeenCalled();
  });

  it('leads someone without the calendar to the overview', async () => {
    mockId = UUID;
    mockAdmin = false;
    await mount();
    expect(await screen.findByText('Zur Übersicht')).toBeTruthy();
    expect(project).not.toHaveBeenCalled();
  });

  it('shows it to someone it was unlocked for', async () => {
    mockId = UUID;
    mockAdmin = false;
    earlyAccess.mockResolvedValue({
      status: 200,
      body: { entries: [{ feature: 'kalender', status: 'granted' }], offered: [] },
    });
    await mount();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
  });
});
