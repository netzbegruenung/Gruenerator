/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { describe, expect, it, jest } from '@jest/globals';
import { requestFriendVisit } from '@gruenerator/chat';
import { renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { useChatDrawerRuntime } from './useChatDrawerRuntime';

jest.mock('@assistant-ui/react-native', () => ({
  useAuiState: jest.fn(),
  useRemoteThreadListRuntime: () => ({ threads: { reload: jest.fn() } }),
}));
jest.mock('@gruenerator/chat', () => ({
  requestFriendVisit: jest.fn(),
  useFriendVisit: jest.fn(),
  subscribeThreadListReload: () => () => {},
  createChatApiClient: () => ({}),
  createGrueneratorThreadListAdapter: () => ({ list: jest.fn() }),
  getDefaultAgent: () => 'gruenerator-universal',
  useAgentStore: {},
  useChatConfigStore: (select: (state: object) => unknown) => select({}),
}));
jest.mock('@gruenerator/shared/api', () => ({ isUnauthorizedError: () => false }));
jest.mock('./useMobileChatRuntime', () => ({ useMobileChatRuntime: jest.fn() }));

describe('useChatDrawerRuntime', () => {
  it('fragt nach dem Briefing, wenn die App wieder aktiv wird', async () => {
    const remove = jest.fn();
    const listen = jest
      .spyOn(AppState, 'addEventListener')
      .mockReturnValue({ remove } as unknown as ReturnType<typeof AppState.addEventListener>);
    const view = await renderHook(() => useChatDrawerRuntime());
    const onChange = listen.mock.calls[0]![1] as (state: string) => void;

    onChange('background');
    expect(requestFriendVisit).not.toHaveBeenCalled();
    onChange('active');
    expect(requestFriendVisit).toHaveBeenCalledTimes(1);

    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });
});
