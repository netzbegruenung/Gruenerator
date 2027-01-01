'use client';

import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useAui,
  useAuiState,
  Tools,
  Suggestions,
  useRemoteThreadListRuntime,
  type RemoteThreadListAdapter,
  ExportedMessageRepository,
  McpAppRenderer,
  McpAppsRemoteHost,
  type ChatModelRunOptions,
  type ChatModelRunResult,
} from '@assistant-ui/react';
import { isApiErrorWithStatus } from '@gruenerator/shared/api';
import { useFriends } from '@gruenerator/shared/hooks';
import { VoxtralDictationAdapter } from '@gruenerator/voice';
import { QueryClientContext } from '@tanstack/react-query';
import {
  type ReactNode,
  useMemo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useShallow } from 'zustand/shallow';

import { ChatThreadListPortal } from '../components/ChatThreadListPortal';
import { grueneratorToolkit } from '../components/tool-ui/GrueneratorToolUIs';
import { chatApiClient, createChatApiClient } from '../context/ChatContext';
import { ChatNavigationProvider, type ChatNavigateOptions } from '../context/ChatNavigationContext';
import { ChatRuntimeReadyProvider } from '../context/ChatRuntimeReadyContext';
import { CurrentUserContext } from '../context/CurrentUserContext';
import { ExternalThreadProvider } from '../context/ExternalThreadContext';
import { useFriendOpened } from '../hooks/useFriendOpened';
import { useFriendVisit } from '../hooks/useFriendVisit';
import { useInterruptSignal, useQueueInterruptGuard } from '../hooks/useQueueInterruptGuard';
import { useQueueWrapUp } from '../hooks/useQueueWrapUp';
import { adoptRejection } from '../lib/adoptRejection';
import { getDefaultAgent } from '../lib/agents';
import { handleDictationError } from '../lib/dictationErrorHandler';
import { hasVoiceApi } from '../lib/instanceState';
import { notifyError } from '../lib/notify';
import { chatSuggestions } from '../lib/suggestions';
import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';

import { ActiveRoleSyncEffect } from './ActiveRoleSyncEffect';
import { AgentSwitchListener } from './AgentSwitchListener';
import { ChatCollaborationBridge } from './ChatCollaborationBridge';
import { GrueneratorAttachmentAdapter } from './GrueneratorAttachmentAdapter';
import {
  createGrueneratorModelAdapter,
  resumeChatTurn,
  type GrueneratorAdapterConfig,
} from './GrueneratorModelAdapter';
import {
  createGrueneratorThreadListAdapter,
  isBriefingUnread,
  markBriefingOpened,
  subscribeThreadTags,
  type ExternalThreadEntry,
} from './GrueneratorThreadListAdapter';
import { mcpShimSandbox } from './mcpShim';
import { toMcpWidgetOutput } from './mcpWidgetOutput';
import { MESSAGE_QUEUE_ENABLED } from './messageQueueFlag';
import { splitLiveTurn } from './resumableStream';
import { subscribeSavedThreadReload } from './savedThreadReload';
import { useShimEffect, useShimMemo, useShimRef } from './tapReactShim';
import { ThreadDataSyncEffect } from './ThreadDataSyncEffect';
import { ThreadListReloadListener } from './ThreadListReloadListener';
import { convertToThreadMessageLike, type LoadedMessage } from './threadMessageConversion';
import { useFeedbackAdapter } from './useFeedbackAdapter';
import { insertSavedMessage, reloadSavedThread } from './voiceThreadSync';

import type { StreamMetadata } from '../hooks/useChatGraphStream';

/**
 * Per-thread history + attachment adapters (`unstable_useAdapters`).
 *
 * Runs inside an assistant-ui tap resource, not a React component: hooks come
 * from `./tapReactShim`, and zustand selector hooks are not available — the
 * chat config is read from the store on each call instead.
 * `aui` goes through a ref so every call sees the current `threadListItem`
 * (resolve lazily, never capture at mount).
 */
/**
 * A saved thread's history, as load() and the retry banner both need it: the
 * rows without a still-running turn (that one is resumed, not imported), and
 * the queued greeting when the thread has nothing else to show.
 */
async function fetchSavedHistory(remoteId: string) {
  const { endpoints } = useChatConfigStore.getState();
  const loaded = await chatApiClient.get<LoadedMessage[]>(
    `${endpoints.messages}?threadId=${remoteId}`
  );
  const { rows, live } = splitLiveTurn(loaded);
  let messages = convertToThreadMessageLike(rows);
  const initialMsg = useAgentStore.getState().pendingInitialAssistantMessage;
  if (messages.length === 0 && initialMsg) {
    messages = [
      {
        role: 'assistant' as const,
        content: [{ type: 'text' as const, text: initialMsg }],
        id: `initial_${remoteId}`,
      },
    ];
    useAgentStore.getState().setPendingInitialAssistantMessage(null);
  }
  return { messages, live };
}

export function useGrueneratorThreadAdapters() {
  const aui = useAui();
  const auiRef = useShimRef(aui);
  useShimEffect(() => {
    auiRef.current = aui;
  });
  const attachmentAdapter = useShimMemo(() => new GrueneratorAttachmentAdapter(), []);

  // A turn still running when the thread loaded: load() takes it out of the
  // history and asks the runtime to resume, resume() re-attaches to it.
  const pendingResume = useShimRef<{ streamId: string; partialText: string } | null>(null);

  // The thread whose history failed to load on a network or server error, so
  // the retry banner (threadRouteError) can fetch it again. history.load() runs
  // once per thread runtime: switching back to the open thread would not.
  const failedLoad = useShimRef<string | null>(null);
  useShimEffect(
    () =>
      useAgentStore.subscribe((state, prev) => {
        const remoteId = failedLoad.current;
        if (!remoteId || state.threadRouteRetry === prev.threadRouteRetry) return;
        failedLoad.current = null;
        // Sent in the meantime: the thread is live again, and importing the
        // server rows would replace what it shows (also checked after the await).
        const blankThread = () => {
          const thread = auiRef.current.thread();
          return thread.getState().messages.length === 0 ? thread : null;
        };
        if (!blankThread()) return;
        // The same steps as load(): import the rows, then re-attach to a turn
        // that is still running on the server.
        fetchSavedHistory(remoteId)
          .then(({ messages, live }) => {
            const thread = blankThread();
            if (!thread) return;
            thread.import(ExportedMessageRepository.fromArray(messages));
            if (!live) return;
            thread.resumeRun({
              // The imported head; the thread's state may not show it yet.
              parentId: messages.at(-1)?.id ?? null,
              stream: (options) => resumeChatTurn(live.streamId, live.partialText, options),
            });
          })
          .catch((error: unknown) => {
            console.error('Error reloading messages:', error);
            failedLoad.current = remoteId;
            useAgentStore.getState().setThreadRouteError(true);
          });
      }),
    [auiRef]
  );

  const history = useShimMemo(
    () => ({
      async load() {
        let remoteId: string | null;
        try {
          const itemState = auiRef.current.threadListItem.getState();
          remoteId = itemState.status === 'new' ? null : (itemState.remoteId ?? null);
        } catch (err) {
          console.warn('[History] Thread entry not available (likely deleted):', err);
          return { messages: [] };
        }

        if (!remoteId) {
          // Fresh draft: no server-side thread yet. assistant-ui's run-start
          // hook calls adapter.initialize() on the first message send, so an
          // abandoned draft never creates an empty "Neue Unterhaltung" row.
          // (currentThreadId is not touched here — see below.)
          const initialMsg = useAgentStore.getState().pendingInitialAssistantMessage;
          if (initialMsg) {
            useAgentStore.getState().setPendingInitialAssistantMessage(null);
            return ExportedMessageRepository.fromArray([
              {
                role: 'assistant' as const,
                content: [{ type: 'text' as const, text: initialMsg }],
                id: 'initial_draft',
              },
            ]);
          }
          return { messages: [] };
        }

        {
          // Deliberately does NOT write currentThreadId. MainThreadSyncEffect is
          // the single steady-state writer, driven by the thread that actually
          // won the switch. This call was the flicker: load() runs per thread
          // instance with no idea whether its thread is still wanted, so a slow
          // response from the thread the user just left landed after the runtime
          // had settled elsewhere — and the URL then followed the wrong one.
          try {
            const { messages: converted, live } = await fetchSavedHistory(remoteId);
            pendingResume.current = live;

            // Compaction state, thread settings and the interpreter's tabular
            // files are loaded by ThreadDataSyncEffect, which keys on the
            // settled main thread: load() runs once per runtime instance, so
            // doing it here skipped every revisit and had no way to tell that
            // its thread had lost a switch race.

            const repository = ExportedMessageRepository.fromArray(converted);
            return live ? { ...repository, unstable_resume: true } : repository;
          } catch (error) {
            console.error('Error loading messages:', error);
            if (isApiErrorWithStatus(error, 404)) {
              // Thread really is gone — clear the stale id to prevent FK
              // violations on the next send.
              useAgentStore.getState().setCurrentThread(null);
            } else {
              // A server hiccup or offline blip. Clearing the id here rendered
              // the thread empty AND made the next message fork a brand-new
              // thread, so the conversation looked lost. Keep the binding and
              // say what happened; the banner offers the retry.
              failedLoad.current = remoteId;
              useAgentStore.getState().setThreadRouteError(true);
              notifyError(
                'Chatverlauf konnte nicht geladen werden',
                'Deine Unterhaltung ist nicht verloren.'
              );
            }
          }
        }

        return { messages: [] };
      },
      async append() {
        // Messages are persisted by the backend SSE stream handler
      },
      async *resume(options: ChatModelRunOptions): AsyncGenerator<ChatModelRunResult, void> {
        const live = pendingResume.current;
        pendingResume.current = null;
        if (live) yield* resumeChatTurn(live.streamId, live.partialText, options);
      },
    }),
    [auiRef]
  );

  return useShimMemo(
    () => ({
      history,
      attachments: attachmentAdapter,
    }),
    [history, attachmentAdapter]
  );
}

function useGrueneratorThreadRuntime() {
  const {
    selectedAgentId,
    selectedModel,
    selectedModelSource,
    enabledTools,
    selectedNotebookId,
    threadMode,
    searchMode,
    customSystemPrompt,
    customRoleName,
    customRoleRef,
    customEnabledTools,
    activeSkillMention,
    activeRecipeId,
    pinnedConnector,
  } = useAgentStore(
    useShallow((s) => ({
      selectedAgentId: s.selectedAgentId,
      selectedModel: s.selectedModel,
      selectedModelSource: s.selectedModelSource,
      enabledTools: s.enabledTools,
      selectedNotebookId: s.selectedNotebookId,
      threadMode: s.threadMode,
      searchMode: s.searchMode,
      customSystemPrompt: s.customSystemPrompt,
      customRoleName: s.customRoleName,
      customRoleRef: s.customRoleRef,
      customEnabledTools: s.customEnabledTools,
      activeSkillMention: s.activeSkillMention,
      activeRecipeId: s.activeRecipeId,
      pinnedConnector: s.pinnedConnector,
    }))
  );
  const incrementMessageCount = useAgentStore((s) => s.incrementMessageCount);

  const getConfig = useCallback((): GrueneratorAdapterConfig => {
    // `auto` is sent through as-is: the server resolves it AFTER the classifier
    // has run, so the choice can depend on the intent (and complexity) of the
    // turn — something we cannot know here, before the request goes out.
    // See apps/api/routes/chat/agents/autoPolicy.ts.
    return {
      agentId: selectedAgentId,
      modelId: selectedModel,
      // Nur eine ausdrückliche Wahl im Wähler ('user') darf serverseitig Large 4
      // freigeben (Plan 2026-12-15-de-modellkosten.md); Persistenz und
      // Auto-Auflösung senden 'auto'.
      modelSelectionSource: selectedModelSource === 'user' ? 'user' : 'auto',
      enabledTools,
      threadId: useAgentStore.getState().currentThreadId,
      selectedNotebookId,
      threadMode,
      searchMode,
      customSystemPrompt,
      customRoleName,
      customRoleRef,
      customEnabledTools,
      activeSkillMention,
      activeRecipeId,
      pinnedConnector,
    };
  }, [
    selectedAgentId,
    selectedModel,
    selectedModelSource,
    enabledTools,
    selectedNotebookId,
    threadMode,
    searchMode,
    customSystemPrompt,
    customRoleName,
    customRoleRef,
    customEnabledTools,
    activeSkillMention,
    activeRecipeId,
    pinnedConnector,
  ]);

  const fetchFn = useChatConfigStore((s) => s.fetch);
  const onUnauthorized = useChatConfigStore((s) => s.onUnauthorized);
  const runtimeApiClient = useMemo(
    () => createChatApiClient(fetchFn, onUnauthorized),
    [fetchFn, onUnauthorized]
  );

  const runtimeApiClientRef = useRef(runtimeApiClient);
  runtimeApiClientRef.current = runtimeApiClient;

  const onThreadCreated = useCallback((newThreadId: string) => {
    // Legacy-Tür der Thread-Erstellung: das Backend mintet nur, wenn der
    // Request keine gültige Thread-UUID trug (Sentinel-Leak, Reap-Recovery).
    // Den Normalfall — lazy `initialize()` im ThreadListAdapter — durchläuft
    // dieselbe Mint+Promotion-Sequenz dort.
    useAgentStore.getState().mintThreadFromDraft(newThreadId);
    useAgentStore.getState().promoteDraftRoleToThread(newThreadId, runtimeApiClientRef.current);
  }, []);

  // Rollenwechsel MITTEN im Thread: `onThreadCreated` feuert nur beim ersten
  // Turn, eine danach gewählte Rolle wäre sonst nie beim Server gelandet.
  //
  // Gebunden an `roleRefSource`, nicht an `customRoleRef`: den Wert setzt auch
  // `loadThreadSettings`, und ein Threadwechsel würde sonst genau das
  // zurückschreiben, was gerade geladen wurde — eine überflüssige Anfrage, im
  // Fehlerfall mit irreführendem Hinweis.
  const roleRefSource = useAgentStore((s) => s.roleRefSource);
  const currentThreadId = useAgentStore((s) => s.currentThreadId);
  useEffect(() => {
    if (roleRefSource !== 'user' || !currentThreadId) return;
    void useAgentStore.getState().saveThreadSettings(currentThreadId, runtimeApiClientRef.current);
    useAgentStore.setState({ roleRefSource: 'load' });
  }, [currentThreadId, roleRefSource]);

  const onComplete = useCallback(
    (_metadata: StreamMetadata) => {
      if (useAgentStore.getState().currentThreadId) {
        incrementMessageCount();
        incrementMessageCount();
      }
    },
    [incrementMessageCount]
  );

  const interruptSignal = useInterruptSignal();
  const modelAdapter = useMemo(
    () =>
      createGrueneratorModelAdapter(getConfig, {
        onThreadCreated,
        onComplete,
        onInterrupt: interruptSignal.notify,
      }),
    [getConfig, onThreadCreated, onComplete, interruptSignal]
  );

  const dictationAdapter = useMemo(
    () => new VoxtralDictationAdapter({ onError: handleDictationError }),
    []
  );

  // Only when the host offers a voice conversation; without the adapter the
  // composer hides its voice button (capabilities.voice). A call runs in this
  // thread: a draft is created first, a card the call creates joins it live,
  // and the thread is read back as saved once the call ends.
  const aui = useAui();
  const messagesEndpoint = useChatConfigStore((s) => s.endpoints.messages);
  const runtimeRef = useRef<ReturnType<typeof useLocalRuntime> | null>(null);
  const voiceThread = useMemo(() => {
    const thread = () => runtimeRef.current?.thread ?? null;
    const messagesUrl = () => {
      const remoteId = aui.threadListItem.getState().remoteId;
      return remoteId ? `${messagesEndpoint}?threadId=${remoteId}` : null;
    };
    return {
      resolveThreadId: async () => (await aui.threadListItem.initialize()).remoteId,
      insert: async (messageId: string) => {
        const url = messagesUrl();
        if (url)
          await insertSavedMessage(
            thread,
            runtimeApiClient,
            url,
            messageId,
            convertToThreadMessageLike
          );
      },
      reload: async () => {
        const url = messagesUrl();
        if (url) await reloadSavedThread(thread, runtimeApiClient, url, convertToThreadMessageLike);
      },
    };
  }, [aui, messagesEndpoint, runtimeApiClient]);
  const createVoiceAdapter = useChatConfigStore((s) => s.voice?.createAdapter);
  const voiceAdapter = useMemo(
    () => createVoiceAdapter?.(voiceThread),
    [createVoiceAdapter, voiceThread]
  );

  const feedbackAdapter = useFeedbackAdapter();

  const runtime = useLocalRuntime(modelAdapter, {
    unstable_humanToolNames: ['ask_human'],
    unstable_enableMessageQueue: MESSAGE_QUEUE_ENABLED,
    adapters: {
      ...(hasVoiceApi() ? { dictation: dictationAdapter } : {}),
      voice: voiceAdapter,
      feedback: feedbackAdapter,
    },
  });
  useEffect(() => {
    runtimeRef.current = runtime;
  }, [runtime]);

  // Rows the server added to this thread on its own (a recurring task). Not
  // while a turn runs here: importing would drop the answer being streamed.
  useEffect(
    () =>
      subscribeSavedThreadReload((threadId) => {
        if (aui.threadListItem.getState().remoteId !== threadId) return;
        if (runtimeRef.current?.thread.getState().isRunning !== false) return;
        voiceThread.reload().catch((err: unknown) => {
          console.warn('[chat] reloading the thread after a server-side message failed', err);
        });
      }),
    [aui, voiceThread]
  );

  // Per thread, not around the thread list: this hook runs once per thread
  // runtime, so `modelAdapter`, `runtime` and the queue being emptied all belong
  // to the same thread. An interrupt on a thread the user has since left leaves
  // the visible thread's queue alone.
  useQueueInterruptGuard(runtime, interruptSignal);
  useQueueWrapUp(runtime);

  return runtime;
}

/**
 * Keeps the store's currentThreadId in lockstep with the active main thread.
 * history.load() only runs once per thread runtime instance, so switching
 * A → draft → back to A would leave a stale id — with lazy thread creation
 * a send in A would then hit the backend with threadId null and mint a wrong
 * new thread. Also nulls the persisted currentThreadId on boot (the initial
 * draft is main); the thread URL is the restore mechanism now.
 */
function MainThreadSyncEffect() {
  const mainRemoteId = useAuiState(
    (s) => s.threads.threadItems.find((t) => t.id === s.threads.mainThreadId)?.remoteId ?? null
  );

  useEffect(() => {
    useAgentStore.getState().setCurrentThread(mainRemoteId);
  }, [mainRemoteId]);

  return null;
}

/**
 * Opening an unread Tagesbriefing marks it (and its bell notification) read.
 * Also re-checks when the thread list lands after the thread became active.
 */
function BriefingOpenedEffect() {
  // Optional: hosts without react-query simply skip the bell refresh.
  const queryClient = useContext(QueryClientContext);
  const mainRemoteId = useAuiState(
    (s) => s.threads.threadItems.find((t) => t.id === s.threads.mainThreadId)?.remoteId ?? null
  );

  useEffect(() => {
    if (!mainRemoteId) return;
    const check = () => {
      if (!isBriefingUnread(mainRemoteId)) return;
      void markBriefingOpened(mainRemoteId).then((sent) => {
        if (sent) void queryClient?.invalidateQueries({ queryKey: ['notifications'] });
      });
    };
    check();
    return subscribeThreadTags(check);
  }, [mainRemoteId, queryClient]);

  return null;
}

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

/**
 * A friend chat on screen counts as opened. The provider outlives the chat page
 * and keeps the thread as main, so the path has to name it too.
 */
function FriendOpenedEffect({ activePath }: { activePath: string | null }) {
  const mainRemoteId = useAuiState(
    (s) => s.threads.threadItems.find((t) => t.id === s.threads.mainThreadId)?.remoteId ?? null
  );
  const tabVisible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === 'visible',
    () => false
  );
  const friend = useFriends().data?.find((f) => f.threadId !== null && f.threadId === mainRemoteId);
  const onScreen =
    activePath === null || (!!friend?.slugSuffix && activePath.endsWith(friend.slugSuffix));
  useFriendOpened(friend?.id ?? null, tabVisible && onScreen);
  return null;
}

/** Hosts without react-query have no friends list to clear. */
function FriendOpenedBridge({ activePath }: { activePath: string | null }) {
  return useContext(QueryClientContext) ? <FriendOpenedEffect activePath={activePath} /> : null;
}

function FriendVisitEffect() {
  useFriendVisit();
  return null;
}

/**
 * Watches for first message completion and triggers title generation.
 * With lazy initialize(), assistant-ui's built-in runEnd trigger fires for
 * new threads; this effect stays as the trigger for legacy pre-created
 * threads (status already "regular" before the first message). The adapter's
 * generateTitle dedupes so double invocation runs its side effects once.
 */
function ThreadTitleEffect() {
  const aui = useAui();
  const messageCount = useAgentStore((s) => s.messageCount);
  const currentThreadId = useAgentStore((s) => s.currentThreadId);
  const titleTriggeredRef = useRef<string | null>(null);

  useEffect(() => {
    if (messageCount >= 2 && currentThreadId && titleTriggeredRef.current !== currentThreadId) {
      try {
        const state = aui.threadListItem.getState();
        // A "new" (not yet initialized) entry makes assistant-ui's
        // generateTitle() reject with `has status "new"` — the store's
        // currentThreadId can already point at a remote thread while the active
        // list item is still the local draft. Those threads are named by
        // assistant-ui's own runEnd trigger and, failing that, by the server on
        // turn persistence; this effect only covers legacy pre-created
        // ("regular") threads.
        if (!state.title && state.status !== 'new') {
          titleTriggeredRef.current = currentThreadId;
          // Async rejection: a try/catch around the call would not see it.
          adoptRejection(aui.threadListItem.generateTitle(), (err) => {
            console.warn('[TitleGen] generateTitle failed:', err);
          });
        }
      } catch (err: unknown) {
        console.warn('[TitleGen] Thread entry not available (likely deleted):', err);
      }
    }
  }, [messageCount, currentThreadId, aui]);

  return null;
}

export function GrueneratorChatRuntimeProvider({
  children,
  userId,
  userName,
  getExternalThreads,
  onThreadTrashed,
  onExternalThreadClick,
  activePath,
  threadListPortalSlotId,
  onNavigate,
}: {
  children: ReactNode;
  userId: string;
  userName?: string;
  getExternalThreads?: () => ExternalThreadEntry[];
  /** A deleted thread went to the Papierkorb (empty and doc chats are removed outright). */
  onThreadTrashed?: (thread: { remoteId: string; title: string | null }) => void;
  onExternalThreadClick?: (externalId: string) => void;
  activePath?: string;
  threadListPortalSlotId?: string;
  /** Host router. Lets the thread list open a thread by navigating to its URL. */
  onNavigate?: (path: string, opts?: ChatNavigateOptions) => void;
}) {
  const fetchFn = useChatConfigStore((s) => s.fetch);
  const onUnauthorized = useChatConfigStore((s) => s.onUnauthorized);
  const providerApiClient = useMemo(
    () => createChatApiClient(fetchFn, onUnauthorized),
    [fetchFn, onUnauthorized]
  );

  // Dynamic @mention data (custom agents, boards, docs) is fetched via
  // useMentionablesQuery() inside GrueneratorComposer — keeps loading lazy
  // (only fires once a chat composer mounts) and removes manual cache
  // management.

  const getExternalThreadsRef = useRef(getExternalThreads);
  getExternalThreadsRef.current = getExternalThreads;
  const onThreadTrashedRef = useRef(onThreadTrashed);
  onThreadTrashedRef.current = onThreadTrashed;

  // Read by the adapter's initialize(); the runtime only exists after the
  // adapter it is built from, hence the ref.
  const runtimeRef = useRef<ReturnType<typeof useRemoteThreadListRuntime> | null>(null);

  const threadListAdapter = useMemo(() => {
    const base = createGrueneratorThreadListAdapter(providerApiClient, getDefaultAgent(), {
      isMainThread: (localId) => {
        const runtime = runtimeRef.current;
        return runtime ? runtime.threads.getState().mainThreadId === localId : true;
      },
      onDelete: (remoteId) => {
        if (useAgentStore.getState().currentThreadId === remoteId) {
          useAgentStore.getState().setCurrentThread(null);
        }
      },
      onTrashed: (remoteId, title) => onThreadTrashedRef.current?.({ remoteId, title }),
      getExternalThreads: () => getExternalThreadsRef.current?.() ?? [],
    });
    return {
      ...base,
      unstable_useAdapters: useGrueneratorThreadAdapters,
    } satisfies RemoteThreadListAdapter;
  }, [providerApiClient]);

  const runtime = useRemoteThreadListRuntime({
    runtimeHook: useGrueneratorThreadRuntime,
    adapter: threadListAdapter,
  });
  runtimeRef.current = runtime;

  // MCP-Apps widget host (SYSTEM MCP tools only): renders any tool part carrying
  // a `ui://` mcp.app pointer as a sandboxed widget iframe, driven through the
  // /api/mcp-apps bridge with the credentialed fetch. Memoized so the widget
  // iframe isn't torn down on every re-render.
  const mcpAppsUrl = useChatConfigStore((s) => s.endpoints.mcpApps);
  const mcpApp = useMemo(() => {
    // The bridge host only ever posts to our string route URL; adapt the store's
    // (string-url) fetch to the standard fetch signature it expects.
    const bridgeFetch: typeof fetch = (input, init) =>
      fetchFn(typeof input === 'string' ? input : input.toString(), init);
    const sandbox = mcpShimSandbox(window.location.origin);
    return McpAppRenderer({
      host: McpAppsRemoteHost({ url: mcpAppsUrl, fetch: bridgeFetch }),
      hostInfo: { name: 'gruenerator', version: '1.0.0' },
      // Our own shim host instead of assistant-ui's; see mcpShim.ts.
      ...(sandbox ? { sandbox } : {}),
      // The widget gets the tool's own result (structuredContent + content
      // blocks), not the model-facing part result; see mcpWidgetOutput.ts.
      forPart: (part) => {
        const output = toMcpWidgetOutput(part.result);
        return output ? { output } : {};
      },
    });
  }, [mcpAppsUrl, fetchFn]);

  const aui = useAui({
    tools: Tools({ toolkit: grueneratorToolkit, mcpApp }),
    suggestions: Suggestions(chatSuggestions),
  });

  const externalCtx = useMemo(
    () => (onExternalThreadClick ? { onClick: onExternalThreadClick, activePath } : null),
    [onExternalThreadClick, activePath]
  );

  // Path and navigate are read through refs so the context value survives
  // navigations: a new value would re-render every thread-list row on every
  // route change, and the rows only need both inside click handlers. The
  // navigate ref matters as much as the path: react-router's `useNavigate()`
  // outside a data router returns a new function on every location change
  // (#6118).
  const activePathRef = useRef<string | null>(activePath ?? null);
  const onNavigateRef = useRef(onNavigate);
  useLayoutEffect(() => {
    activePathRef.current = activePath ?? null;
    onNavigateRef.current = onNavigate;
  }, [activePath, onNavigate]);
  const hasNavigation = onNavigate != null;
  const navigationCtx = useMemo(
    () =>
      hasNavigation
        ? {
            navigate: (path: string, opts?: ChatNavigateOptions) =>
              onNavigateRef.current?.(path, opts),
            getActivePath: () => activePathRef.current,
          }
        : null,
    [hasNavigation]
  );

  return (
    <ChatRuntimeReadyProvider>
      <AssistantRuntimeProvider aui={aui} runtime={runtime}>
        <ChatNavigationProvider value={navigationCtx}>
          <ExternalThreadProvider value={externalCtx}>
            <MainThreadSyncEffect />
            {/* After MainThreadSyncEffect: it writes currentThreadId, which the
              per-thread loads below use as their "still current" guard. */}
            <ThreadDataSyncEffect />
            {/* After ThreadDataSyncEffect: the account-wide default role only
              applies to a draft, and the thread's own settings must have had
              their chance to land first. */}
            <ActiveRoleSyncEffect />
            <ThreadTitleEffect />
            <AgentSwitchListener />
            <ThreadListReloadListener />
            <BriefingOpenedEffect />
            <FriendOpenedBridge activePath={activePath ?? null} />
            <FriendVisitEffect />
            {threadListPortalSlotId && <ChatThreadListPortal slotId={threadListPortalSlotId} />}
            <CurrentUserContext.Provider value={userId}>
              <ChatCollaborationBridge userId={userId} userName={userName} runtime={runtime}>
                {children}
              </ChatCollaborationBridge>
            </CurrentUserContext.Provider>
          </ExternalThreadProvider>
        </ChatNavigationProvider>
      </AssistantRuntimeProvider>
    </ChatRuntimeReadyProvider>
  );
}
