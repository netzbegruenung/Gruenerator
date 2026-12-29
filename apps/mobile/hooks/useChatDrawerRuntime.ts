import {
  useAuiState,
  useRemoteThreadListRuntime,
  type RemoteThreadListAdapter,
} from '@assistant-ui/react-native';
import {
  createGrueneratorThreadListAdapter,
  getDefaultAgent,
  useAgentStore,
  useChatConfigStore,
  createChatApiClient,
  requestFriendVisit,
  useFriendVisit,
  subscribeThreadListReload,
  createThreadHistoryAdapter,
  convertToThreadMessageLike,
  transformMessageLike,
  resumeChatTurn,
} from '@gruenerator/chat';
import { isUnauthorizedError } from '@gruenerator/shared/api';
import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { useMobileChatRuntime } from './useMobileChatRuntime';

function useDrawerRuntimeHook() {
  const remoteId = useAuiState((s) => s.threadListItem.remoteId);

  const fetchFn = useChatConfigStore((s) => s.fetch);
  const onUnauthorized = useChatConfigStore((s) => s.onUnauthorized);
  const apiClient = useMemo(
    () => createChatApiClient(fetchFn, onUnauthorized),
    [fetchFn, onUnauthorized]
  );

  const historyAdapter = useMemo(() => {
    if (!remoteId) return undefined;
    return createThreadHistoryAdapter(
      remoteId,
      apiClient,
      convertToThreadMessageLike,
      transformMessageLike,
      resumeChatTurn
    );
  }, [remoteId, apiClient]);

  return useMobileChatRuntime(
    historyAdapter ? { adapters: { history: historyAdapter } } : undefined
  );
}

// assistant-ui calls this as a hook inside its own runtime component; the
// compiler only objects to passing a `use*`-named value (#4419).
const drawerRuntimeHook = useDrawerRuntimeHook;

export function useChatDrawerRuntime() {
  useFriendVisit();
  // Die App bleibt tagelang offen: Zurückkommen zählt wie ein Start.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') requestFriendVisit();
    });
    return () => sub.remove();
  }, []);
  const fetchFn = useChatConfigStore((s) => s.fetch);
  const onUnauthorized = useChatConfigStore((s) => s.onUnauthorized);
  const apiClient = useMemo(
    () => createChatApiClient(fetchFn, onUnauthorized),
    [fetchFn, onUnauthorized]
  );

  const adapter = useMemo(() => {
    const base = createGrueneratorThreadListAdapter(apiClient, getDefaultAgent(), {
      onDelete: (remoteId) => {
        if (useAgentStore.getState().currentThreadId === remoteId) {
          useAgentStore.getState().setCurrentThread(null);
        }
      },
    });
    // On web a 401 from list() drives the atomic teardown+redirect. Mobile has
    // no such redirect (mobileOnUnauthorized only warns), so keep the prior
    // graceful behavior here: a dead session yields an empty drawer, not an
    // error state in the RN runtime.
    const drawerAdapter: RemoteThreadListAdapter = {
      ...base,
      list: async (params) => {
        try {
          return await base.list(params);
        } catch (error) {
          if (isUnauthorizedError(error)) return { threads: [] };
          throw error;
        }
      },
    };
    return drawerAdapter;
  }, [apiClient]);

  const runtime = useRemoteThreadListRuntime({
    runtimeHook: drawerRuntimeHook,
    adapter,
  });

  // Web mounts ThreadListReloadListener (`@assistant-ui/react`); the drawer
  // subscribes directly, so a friend thread created after the first list() shows up.
  useEffect(() => subscribeThreadListReload(() => void runtime.threads.reload()), [runtime]);

  return runtime;
}
