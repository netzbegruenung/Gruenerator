'use client';

/* eslint-disable react-hooks/refs --
   Latest-ref pattern: the selection reader is mirrored into a ref so the memoized adapter
   reads the live selection without rebuilding. */
import { useAui } from '@assistant-ui/react';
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
  type SitesAssistantPanelProps,
  type SitesAssistantTarget,
} from '@gruenerator/sites';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';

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
      getRequestContext: (): ChatRequestContext => ({
        currentSite: { id: siteId, ...selectionRef.current() },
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

/** Sends the creator's change request into this site's thread, once. */
function SendHandedOver({ initialMessage, onInitialMessageSent }: SitesAssistantPanelProps) {
  const aui = useAui();
  // StrictMode runs the effect twice before the cleared store reaches this prop.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!initialMessage || sent.current === initialMessage) return;
    sent.current = initialMessage;
    onInitialMessageSent();
    aui.composer.setText(initialMessage);
    aui.composer.send();
  }, [aui, initialMessage, onInitialMessageSent]);
  return null;
}

function SitesChatPanel(props: SitesAssistantPanelProps) {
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
    <>
      <SendHandedOver {...props} />
      <GrueneratorThread
        userLocale={userLocale}
        firstName={state.userName ?? null}
        density="compact"
        showToolToggles={false}
        openingQuestions={OPENING_QUESTIONS}
      />
    </>
  );
}

export const SITES_ASSISTANT: SitesAssistant = {
  Provider: SitesChatProvider,
  Panel: SitesChatPanel,
};
