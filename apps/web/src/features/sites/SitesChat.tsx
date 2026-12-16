'use client';

import { useAui } from '@assistant-ui/react';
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
import {
  SITE_CHOICE_EVENT,
  SITE_CREATED_EVENT,
  SITE_SKETCH_EVENT,
  type SiteChoiceEventDetail,
  type SiteSketchEventDetail,
  type SiteSketchQuestion,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  type SitesAssistant,
  type SitesAssistantControls,
  type SitesAssistantTarget,
} from '@gruenerator/sites';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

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

/** The creator's first message: what to tell it, with an example in the empty composer. */
const CREATE_OPENING = {
  text: 'Erzähl mir in ein paar Sätzen von dir: wer du bist, wofür du kandidierst und welche Themen dir wichtig sind. Stichpunkte reichen, ein Lebenslauf oder Flyer als PDF auch. Du siehst deine Website dabei entstehen und kannst danach alles im Editor ändern.',
  example:
    'Ich bin Anna, Erzieherin, und kandidiere für den Gemeinderat in Freiburg. Mir sind Radwege und Kinderbetreuung wichtig.',
};

/** Before the chat: the greeting with the person's first name and one pixel button to begin. */
function CreateStart({ userName, onStart }: { userName: string | null; onStart: () => void }) {
  const firstName = userName?.trim().split(/\s+/)[0];
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-4 pt-2 pb-4 sm:gap-6 lg:my-auto lg:py-4">
      <h1 className="m-0 font-['Raleway','PT_Sans',sans-serif] text-4xl leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[56px] sm:leading-[62px]">
        {firstName ? `Bauen wir deine Website, ${firstName}.` : 'Bauen wir deine Website.'}
      </h1>
      <p className="m-0 max-w-[440px] text-base leading-relaxed text-pretty text-foreground-muted">
        Aus ein paar Sätzen über dich entsteht deine Website. Danach kannst du alles im Editor
        ändern.
      </p>
      <button type="button" className="site-create__pixel-button" onClick={onStart}>
        <span aria-hidden="true">▶ </span>Starten
      </button>
    </div>
  );
}

/**
 * Site creator (/sites/erstellen): the same chat on a fresh thread of its own. `siteCreate` on
 * the request gives the model the creator's guide plus `site_skizze` and `site_anlegen`; their
 * cards fire the events the creator draws the phone from.
 */
function SiteCreatePanel() {
  const user = useAuthStore((s) => s.user);
  // One thread per visit: a second visit starts a new conversation.
  const [visit] = useState(() => crypto.randomUUID());
  const adapter = useMemo<EditorSurfaceAdapter>(
    () => ({
      surface: 'site',
      agentId: AGENT_ID,
      targetId: `site-create-${visit}`,
      collaboration: false,
      threadQueryKey: ['sites', 'create-chat-thread', visit],
      resolveThreadId: async () => {
        const result = await getContractsClient().threads.create({
          body: { agentId: AGENT_ID, title: 'Neue Website', threadType: 'chat' },
        });
        if (result.status !== 201) {
          throw new ApiError(result.status, `Thread creation failed: ${result.status}`);
        }
        return result.body.id;
      },
      getRequestContext: (): ChatRequestContext => ({ siteCreate: true }),
      getTools: () => ({
        enabledTools: {
          search: false,
          web: false,
          examples: false,
          pressemitteilung_examples: false,
          research: false,
        },
        customEnabledTools: {},
      }),
      registerEditHandler: NO_EDIT_HANDLER,
      attachments: true,
    }),
    [visit]
  );
  return (
    <EditorAssistantProvider
      adapter={adapter}
      userId={user ? String(user.id) : null}
      userName={user?.display_name ?? null}
      aiEditEnabled
    >
      <SiteCreateThread />
    </EditorAssistantProvider>
  );
}

/** A tap on an option the phone shows answers in the chat, as if typed. Needs the runtime. */
function AnswerFromPhone() {
  const aui = useAui();
  useEffect(() => {
    const onChoice = (e: Event) => {
      const { text } = (e as CustomEvent<SiteChoiceEventDetail>).detail;
      if (aui.thread().getState().isRunning) return;
      aui.thread().append(text);
    };
    window.addEventListener(SITE_CHOICE_EVENT, onChoice);
    return () => window.removeEventListener(SITE_CHOICE_EVENT, onChoice);
  }, [aui]);
  return null;
}

/**
 * Ja/Nein right above the composer on narrow screens, where the thumb is; wide screens show
 * them under the phone. A tap answers like the phone's buttons do.
 */
function QuickReplies() {
  const [question, setQuestion] = useState<SiteSketchQuestion | null>(null);
  useEffect(() => {
    const onSketch = (e: Event) =>
      setQuestion((e as CustomEvent<SiteSketchEventDetail>).detail.frage ?? null);
    const onDone = () => setQuestion(null);
    window.addEventListener(SITE_SKETCH_EVENT, onSketch);
    window.addEventListener(SITE_CREATED_EVENT, onDone);
    window.addEventListener(SITE_CHOICE_EVENT, onDone);
    return () => {
      window.removeEventListener(SITE_SKETCH_EVENT, onSketch);
      window.removeEventListener(SITE_CREATED_EVENT, onDone);
      window.removeEventListener(SITE_CHOICE_EVENT, onDone);
    };
  }, []);
  if (!question) return null;
  const answer = (text: string) => {
    const detail: SiteChoiceEventDetail = { text };
    window.dispatchEvent(new CustomEvent(SITE_CHOICE_EVENT, { detail }));
  };
  const button =
    'min-h-11 flex-1 cursor-pointer rounded-full border-0 px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  return (
    <div className="flex gap-2 px-2 pt-2 lg:hidden">
      <button
        type="button"
        className={`${button} bg-primary-600 text-white hover:bg-primary-600/90`}
        onClick={() => answer('Ja')}
      >
        Ja
      </button>
      <button
        type="button"
        className={`${button} bg-surface text-foreground hover:bg-primary/5`}
        onClick={() => answer('Nein')}
      >
        Nein
      </button>
    </div>
  );
}

const CREATE_COMPOSER_SLOTS = { aboveInput: <QuickReplies /> };

function SiteCreateThread() {
  const state = useEditorAssistant();
  const userLocale = useAuthStore((s) => s.locale);
  const userName = useAuthStore((s) => s.user?.display_name ?? null);
  const [started, setStarted] = useState(false);
  if (state.status === 'guest') {
    return <Status>Bitte melde dich an, um den Chat zu nutzen.</Status>;
  }
  if (!started) return <CreateStart userName={userName} onStart={() => setStarted(true)} />;
  if (state.status === 'loading') return <Status>Lade Chat …</Status>;
  if (state.status === 'error') {
    return <Status>Chat konnte nicht geladen werden: {state.error.message}</Status>;
  }
  return (
    <>
      <AnswerFromPhone />
      <GrueneratorThread
        userLocale={userLocale}
        firstName={state.userName ?? null}
        showToolToggles={false}
        plusMenu="upload"
        composerSlots={CREATE_COMPOSER_SLOTS}
        composerDisclaimer="Nichts wird veröffentlicht: Deine Website bleibt ein Entwurf, bis du sie freigibst."
        openingMessage={CREATE_OPENING}
      />
    </>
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
  CreatePanel: SiteCreatePanel,
  useControls: useSitesChatControls,
};
