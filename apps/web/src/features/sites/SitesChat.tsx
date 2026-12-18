'use client';

/* eslint-disable react-hooks/refs --
   Latest-ref pattern: the selection reader is mirrored into a ref so the memoized adapter
   reads the live selection without rebuilding. */
import {
  EditorAssistantProvider,
  GrueneratorThread,
  useEditorAssistant,
  type ChatRequestContext,
  type EditorSurfaceAdapter,
} from '@gruenerator/chat';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  type SitesAssistant,
  type SitesAssistantControls,
  type SitesAssistantTarget,
} from '@gruenerator/sites';
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';

import { useAuthStore } from '@/stores/authStore';

/**
 * KI-Seitenleiste im Sites-Editor: the shared editor chat, bound to one Website.
 *
 * The site tools write the draft through Hocuspocus, so a change shows up in the editor over
 * Yjs like any collaborator's; there is no client-side apply and no AI-edit toggle (each step
 * has „Zurücknehmen“ on its card instead). The server binds the tools after an editor-role
 * check on `currentSite`.
 */
const AGENT_ID = 'gruenerator-universal';
const NO_EDIT_HANDLER = () => () => {};

/** The empty thread's start suggestions: one for each kind of change the chat can make. */
const OPENING_QUESTIONS = [
  'Schreib die Texte auf der Startseite frischer und kürzer.',
  'Füge eine Unterseite „Über mich“ hinzu.',
  'Baue die Startseite neu auf: ',
] as const;

function SitesChatProvider({
  siteId,
  getSelection,
  children,
}: SitesAssistantTarget & { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const selectionRef = useRef(getSelection);
  selectionRef.current = getSelection;

  const adapter = useMemo<EditorSurfaceAdapter>(
    () => ({
      surface: 'site',
      agentId: AGENT_ID,
      targetId: siteId,
      threadQueryKey: ['sites', siteId, 'chat-thread'],
      resolveThreadId: async () => {
        const result = await getContractsClient().sites.getSiteChatThread({
          params: { id: siteId },
          body: {},
        });
        if (result.status !== 200) {
          throw new ApiError(result.status, `Chat thread lookup failed: ${result.status}`);
        }
        return result.body.threadId;
      },
      // Awaited: in the article editor this first saves the draft the model is about to read.
      getRequestContext: async (): Promise<ChatRequestContext> => ({
        currentSite: { id: siteId, ...(await selectionRef.current()) },
      }),
      getTools: () => ({
        enabledTools: {
          search: true,
          web: true,
          examples: false,
          pressemitteilung_examples: false,
          research: false,
        },
        customEnabledTools: {},
      }),
      registerEditHandler: NO_EDIT_HANDLER,
      attachments: true,
    }),
    [siteId]
  );

  return (
    <EditorAssistantProvider
      adapter={adapter}
      userId={user ? String(user.id) : null}
      userName={user?.display_name ?? null}
      aiEditEnabled
    >
      {children}
    </EditorAssistantProvider>
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-sm text-foreground-muted">
      {children}
    </div>
  );
}

function SitesChatPanel({
  openingQuestions = OPENING_QUESTIONS,
}: {
  openingQuestions?: readonly string[];
}) {
  const state = useEditorAssistant();
  const userLocale = useAuthStore((s) => s.locale);
  if (state.status === 'guest') {
    return <Status>Bitte melde dich an, um den Chat zu nutzen.</Status>;
  }
  if (state.status === 'loading') return <Status>Lade Chat …</Status>;
  if (state.status === 'error') {
    return <Status>Chat konnte nicht geladen werden: {state.error.message}</Status>;
  }
  return (
    <GrueneratorThread
      userLocale={userLocale}
      firstName={state.userName ?? null}
      density="compact"
      showToolToggles={false}
      openingQuestions={openingQuestions}
    />
  );
}

const NO_SUBSCRIPTION = () => () => {};

/** The article editor watches the run (to reload its article afterwards) and fills the composer. */
function useSitesChatControls(): SitesAssistantControls | null {
  const state = useEditorAssistant();
  const runtime = state.status === 'ready' ? state.runtime : null;
  const running = useSyncExternalStore(
    runtime ? (notify) => runtime.thread.subscribe(notify) : NO_SUBSCRIPTION,
    () => runtime?.thread.getState().isRunning ?? false
  );
  return useMemo(
    () =>
      runtime
        ? { running, prefill: (text: string) => runtime.thread.composer.setText(text) }
        : null,
    [runtime, running]
  );
}

export const SITES_ASSISTANT: SitesAssistant = {
  Provider: SitesChatProvider,
  Panel: SitesChatPanel,
  useControls: useSitesChatControls,
};
