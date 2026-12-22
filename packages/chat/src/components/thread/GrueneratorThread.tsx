'use client';

import {
  AuiIf,
  ThreadPrimitive,
  SelectionToolbarPrimitive,
  useVoiceControls,
} from '@assistant-ui/react';
import { useAuiState } from '@assistant-ui/store';
import { useCollaborators, PresenceAvatars, TypingIndicator } from '@gruenerator/collab';
import { useAnnouncement } from '@gruenerator/ui';
import { QuoteIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useChatCollaborationContext } from '../../context/ChatCollaborationContext';
import { useComposerDraftPersistence } from '../../hooks/useComposerDraftPersistence';
import { setMentionLocale } from '../../lib/mentionables';
import { useActiveAgentMeta } from '../../lib/useActiveAgentMeta';
import { cn } from '../../lib/utils';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';
import { VoiceOrb } from '../assistant-ui/voice';
import { GrueneratorHomeIconLoading } from '../icons';

import { AssistantMessage } from './AssistantMessage';
import { AutoMessageSender } from './AutoMessageSender';
import {
  ChatDensityContext,
  ChatMessageActionsContext,
  ChatRoleBadgeContext,
  type ChatDensity,
} from './chatDensityContext';
import { CompactionIndicator } from './CompactionIndicator';
import { GrueneratorComposer } from './GrueneratorComposer';
import { InlineAttachmentNotice } from './InlineAttachmentNotice';
import { ThreadLoadingSkeleton } from './ThreadLoadingSkeleton';
import { ThreadProjectCrumb } from './ThreadProjectCrumb';
import { ThreadSearchBar } from './ThreadSearchBar';
import { UserMessage } from './UserMessage';
import { useRunAnnouncements } from './useRunAnnouncements';
import { WelcomeScreen } from './WelcomeScreen';

interface GrueneratorThreadProps {
  onNavigate?: (path: string) => void;
  firstName?: string | null;
  density?: ChatDensity;
  toolbarExtra?: ReactNode;
  showMentions?: boolean;
  showPlusMenu?: boolean;
  /** `upload`: the plus becomes a plain „Datei anhängen“ button (see the composer). */
  plusMenu?: 'full' | 'upload';
  /** Replaces the composer's line under the input (the AI disclaimer by default). */
  composerDisclaimer?: string;
  showToolToggles?: boolean;
  showModelPicker?: boolean;
  /** The action row under each answer (copy, read aloud, as document). On by default. */
  showMessageActions?: boolean;
  /** „Als <Rolle>" over the person's messages. On by default. */
  showRoleBadge?: boolean;
  /** Start suggestions on the empty thread instead of the agent's (an editor's own tasks). */
  openingQuestions?: readonly string[];
  /**
   * The welcome screen (greeting, description, start suggestions) on the empty
   * thread. On by default; a small floating chat starts empty instead.
   */
  showWelcome?: boolean;
  /**
   * The conversation's first line, said by the Grünerator: replaces the welcome screen and stays
   * above the messages as an answer (the site creator opens with what to tell it). `example`
   * stands in the empty composer as its placeholder until the first message.
   */
  openingMessage?: { text: string; example?: string };
  composerSlots?: {
    aboveInput?: ReactNode;
    belowInput?: ReactNode;
    sendAdornment?: ReactNode;
  };
  requireProfileHydration?: boolean;
  /**
   * Strg/Cmd+F opens find-in-conversation. Off by default: the side-panel
   * assistants (Docs, Sheets, Präsentationen, Boards) render this same thread
   * next to a document, and there Cmd+F belongs to the document.
   */
  enableSearch?: boolean;
  enablePastedTextAttachments?: boolean;
  /**
   * Extra classes on the thread's root. The one surface a consumer can dress:
   * the root carries `bg-background`, so a page that wants its own ground under
   * the conversation — web's `chat-thread-glow` band under the composer — has to
   * paint it here rather than on an ancestor, which the root would cover.
   */
  className?: string;
  /**
   * Which composer the thread wears — `card` (input above its own toolbar row)
   * or `pill` (one capsule). Defaults to `card`, which is what every consumer
   * had before this prop existed.
   *
   * The choice belongs to the consumer, not to this component: the browser and
   * the desktop shell render the same thread and want different answers.
   */
  composerVariant?: 'card' | 'pill';
  /**
   * User's locale (`'de-DE'` or `'de-AT'`). Plumbed into `useActiveAgentMeta`
   * so the welcome screen (greeting, opening questions, party-name
   * placeholders) renders AT-flavored copy for Austrian users. Defaults to
   * `'de-DE'` when the consumer hasn't wired locale through yet.
   */
  userLocale?: string;
}

const noActivity = () => null;
const noSubscription = () => () => {};

function VoiceOrbOverlay() {
  const { disconnect } = useVoiceControls();
  const voice = useChatConfigStore((s) => s.voice);
  const activity = useSyncExternalStore(
    voice?.subscribeActivity ?? noSubscription,
    voice?.getActivity ?? noActivity
  );
  useAnnouncement(activity ? `${activity} …` : '', 'polite');
  const disconnectRef = useRef(disconnect);
  disconnectRef.current = disconnect;

  // Privacy: when the overlay unmounts (route change, parent unmount, voice
  // capability removed), end the session. The adapter's tearDown is
  // idempotent, so this is safe even when the unmount was *caused* by the
  // session ending normally.
  useEffect(() => {
    return () => disconnectRef.current();
  }, []);

  // Float as a thread-anchored indicator instead of a full-screen modal so
  // the live transcript (auto-rendered from emitTranscript) stays visible
  // and the user reads the conversation in parallel with the audio.
  return (
    <div className="absolute left-1/2 top-6 z-30 flex -translate-x-1/2 flex-col items-center gap-1 animate-in fade-in zoom-in-90 duration-300">
      <button
        type="button"
        onClick={() => disconnect()}
        aria-label="Sprachsitzung beenden"
        className="relative grid place-items-center rounded-full p-2 transition-transform hover:scale-105"
      >
        <VoiceOrb className="size-44 drop-shadow-2xl md:size-56" />
        {/* Turns while the agent looks something up. */}
        <GrueneratorHomeIconLoading
          loading
          aria-hidden
          className={cn(
            'absolute size-12 text-white drop-shadow transition-[opacity,transform] duration-300',
            activity ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
          )}
        />
      </button>
      <p className="min-h-5 text-sm text-foreground-muted">{activity ? `${activity} …` : null}</p>
      {/* Kennzeichnung als KI-Dialog (Art. 50 Abs. 1 KI-VO): der Orb allein
          sagt nicht, dass hier eine KI antwortet. */}
      <p className="rounded-full bg-background/80 px-3 py-1 text-xs font-medium text-foreground-muted backdrop-blur">
        KI-Sprachdialog — Antworten werden von einer KI erzeugt
      </p>
    </div>
  );
}

export function GrueneratorThread({
  onNavigate,
  firstName,
  density = 'comfortable',
  toolbarExtra,
  showMentions,
  showPlusMenu,
  showToolToggles,
  showModelPicker,
  showMessageActions = true,
  showRoleBadge = true,
  openingQuestions,
  showWelcome = true,
  openingMessage,
  plusMenu,
  composerDisclaimer,
  composerSlots,
  requireProfileHydration,
  enableSearch = false,
  className,
  composerVariant = 'card',
  enablePastedTextAttachments,
  userLocale,
}: GrueneratorThreadProps = {}) {
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const isEmpty = useAuiState((s) => s.thread.isEmpty);
  const examplePlaceholder = isEmpty ? (openingMessage?.example ?? null) : null;
  useRunAnnouncements(isRunning);
  useComposerDraftPersistence();
  const messageComponents = useMemo(() => ({ UserMessage, AssistantMessage }), []);
  // The Viewport owns the scroll box AND the viewport context provider, which
  // is rendered inside it — a sibling above cannot read that context, but the
  // primitive forwards its ref, so the element itself is reachable.
  const viewportRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // Bumped on every Cmd+F so a second press re-selects the field rather than
  // closing the bar; the bar focuses whenever this changes.
  const [searchFocusToken, setSearchFocusToken] = useState(0);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  useEffect(() => {
    if (!enableSearch) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'f' || !(event.metaKey || event.ctrlKey) || event.altKey) return;
      // Scoping the browser's own find to this conversation is the feature:
      // native find also matches the composer, the sidebar and every tool chip,
      // and has no notion of "hit 3 of 12 in this thread".
      event.preventDefault();
      setSearchOpen(true);
      setSearchFocusToken((token) => token + 1);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enableSearch]);
  const collab = useChatCollaborationContext();
  const collaborators = useCollaborators(collab?.provider ?? null);
  const isCompact = density === 'compact';
  const activeAgent = useActiveAgentMeta(userLocale);
  const threadRoutePending = useAgentStore((st) => st.threadRoutePending);
  // Der @-Picker filtert nach Land. Gesetzt wurde das bisher nur in ChatPage —
  // wer Docs, Sheets, Boards oder die Suche direkt öffnete, bekam die
  // deutsche Auswahl.
  useEffect(() => {
    if (userLocale) setMentionLocale(userLocale);
  }, [userLocale]);

  return (
    <ChatDensityContext.Provider value={density}>
      <ChatMessageActionsContext.Provider value={showMessageActions}>
        <ChatRoleBadgeContext.Provider value={showRoleBadge}>
          <ThreadPrimitive.Root
            className={cn('relative flex h-full min-h-0 flex-col bg-background', className)}
          >
            <AutoMessageSender />

            {!isCompact && <ThreadProjectCrumb />}

            {collaborators.length > 0 && (
              <div className="absolute top-3 left-3 z-10 pointer-events-auto">
                <PresenceAvatars collaborators={collaborators} compact />
              </div>
            )}

            {enableSearch && searchOpen && (
              <ThreadSearchBar
                viewportRef={viewportRef}
                focusToken={searchFocusToken}
                onClose={closeSearch}
                className="absolute top-3 left-1/2 z-20 -translate-x-1/2"
              />
            )}

            <ThreadPrimitive.Viewport
              ref={viewportRef}
              className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden scrollbar-thin"
            >
              {/* `relative` hält absolut positionierte Nachfahren (v. a. `sr-only`)
              im Scrollbereich: sonst ist ihr Enthaltender-Block der Root
              oberhalb des Viewports, ihr Überhang entkommt dessen Kappung und
              verlängert das Dokument. */}
              <div
                className={
                  isCompact
                    ? 'relative flex flex-grow flex-col gap-2 px-2 pt-3 pb-2'
                    : 'relative flex flex-grow flex-col gap-6 px-[var(--thread-inline,1rem)] pt-8 pb-4 sm:px-[var(--thread-inline,1.5rem)] lg:px-[var(--thread-inline,2rem)]'
                }
              >
                {/* While the linked thread is still opening, main is the blank
                    draft: show the skeleton, not that draft's welcome (#5701). */}
                {openingMessage ? (
                  <div
                    className={
                      isCompact
                        ? 'mx-auto w-full min-w-0 pl-8'
                        : 'mx-auto w-full min-w-0 max-w-3xl sm:pl-12'
                    }
                  >
                    <span className="sr-only">KI-generierte Antwort:</span>
                    <p className="m-0 leading-relaxed text-pretty text-foreground">
                      {openingMessage.text}
                    </p>
                  </div>
                ) : showWelcome ? (
                  <AuiIf condition={(s) => s.thread.isEmpty && !threadRoutePending}>
                    <WelcomeScreen
                      firstName={firstName ?? null}
                      description={activeAgent?.description}
                      questions={(openingQuestions ?? activeAgent?.openingQuestions)?.map(
                        (text) => ({
                          text,
                        })
                      )}
                      avatar={activeAgent?.avatar}
                      {...(activeAgent?.icon ? { icon: activeAgent.icon } : {})}
                      {...(activeAgent?.welcomeQuestion
                        ? { welcomeQuestion: activeAgent.welcomeQuestion }
                        : {})}
                    />
                  </AuiIf>
                ) : null}

                <AuiIf condition={(s) => s.thread.isLoading || threadRoutePending}>
                  <ThreadLoadingSkeleton compact={isCompact} />
                </AuiIf>

                <CompactionIndicator />

                <ThreadPrimitive.Messages components={messageComponents} />

                <InlineAttachmentNotice />

                {collab && collab.typingUsers.length > 0 && (
                  <TypingIndicator names={collab.typingUsers} />
                )}
              </div>
            </ThreadPrimitive.Viewport>

            <AuiIf condition={(s) => s.thread.capabilities.voice && s.thread.voice != null}>
              <VoiceOrbOverlay />
            </AuiIf>

            <SelectionToolbarPrimitive.Root className="flex items-center gap-1 rounded-lg border border-border bg-background px-1 py-1 shadow-md">
              <SelectionToolbarPrimitive.Quote className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-foreground-muted hover:bg-primary/10 hover:text-foreground">
                <QuoteIcon className="size-3.5" />
                Zitieren
              </SelectionToolbarPrimitive.Quote>
            </SelectionToolbarPrimitive.Root>

            <GrueneratorComposer
              variant={composerVariant}
              isRunning={isRunning}
              onNavigate={onNavigate}
              firstName={firstName}
              toolbarExtra={toolbarExtra}
              insideAgent={!!activeAgent}
              {...(showMentions !== undefined && { showMentions })}
              {...(showPlusMenu !== undefined && { showPlusMenu })}
              {...(plusMenu ? { plusMenu } : {})}
              {...(composerDisclaimer
                ? { disclaimer: composerDisclaimer, disclaimerCompact: composerDisclaimer }
                : {})}
              {...(showToolToggles !== undefined && { showToolToggles })}
              {...(showModelPicker !== undefined && { showModelPicker })}
              {...(composerSlots ? { slots: composerSlots } : {})}
              {...(requireProfileHydration !== undefined && { requireProfileHydration })}
              {...(enablePastedTextAttachments !== undefined && { enablePastedTextAttachments })}
              {...(examplePlaceholder ? { placeholder: examplePlaceholder } : {})}
            />
          </ThreadPrimitive.Root>
        </ChatRoleBadgeContext.Provider>
      </ChatMessageActionsContext.Provider>
    </ChatDensityContext.Provider>
  );
}
