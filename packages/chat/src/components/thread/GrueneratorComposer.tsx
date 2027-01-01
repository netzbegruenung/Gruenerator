'use client';

import {
  AuiIf,
  ComposerPrimitive,
  unstable_useComposerInputHistory,
  useAui,
  useAuiEvent,
  useVoiceControls,
  useVoiceState,
} from '@assistant-ui/react';
import { useAuiState } from '@assistant-ui/store';
import { type SharepicVorlage } from '@gruenerator/contracts';
import { useMobileKeyboardOffset } from '@gruenerator/shared/hooks';
import { mcpBrandColor } from '@gruenerator/shared/utils';
import { cn, useIsMobile, useMeasuredCornerReservation } from '@gruenerator/ui';
import { ArrowUp, Mic, Paperclip, Plug, Scan, Search, Square, X } from 'lucide-react';
import {
  memo,
  startTransition,
  useEffect,
  useId,
  useRef,
  useState,
  useCallback,
  type ClipboardEvent,
  type SyntheticEvent,
} from 'react';
import { RiVoiceAiFill } from 'react-icons/ri';

import { useChatCollaborationContext } from '../../context/ChatCollaborationContext';
import { useMentionablesQuery } from '../../hooks/useMentionablesQuery';
import { answerOpenCard } from '../../lib/answerOpenCard';
import { handleAttachmentAddError } from '../../lib/attachmentErrorHandler';
import { getCaretCoords } from '../../lib/caretPosition';
import { COMPOSER_TOOLS, showsSearchDepth } from '../../lib/composerControls';
import { connectorBrandIcon } from '../../lib/connectorBrand';
import {
  registerDocumentSlug,
  buildDocumentMentionAttachment,
  buildCollabDocAttachment,
  type DocumentMention,
  type CollabDocSelection,
} from '../../lib/documentMentionables';
import {
  getMessageInputLabel,
  getProductName,
  getRecipeLibraryPath,
} from '../../lib/instanceState';
import { mentionableKey, vorlageToMentionable, type Mentionable } from '../../lib/mentionables';
import {
  buildConnectAttachment,
  buildWebpageAttachment,
  buildWolkeAttachment,
} from '../../lib/mentionAttachments';
import { getFilteredMentionables, detectMention } from '../../lib/mentionDetection';
import {
  buildMentionPrefix,
  computePillMentionInsertion,
  liftVorlageToken,
  withPinnedConnectorToken,
} from '../../lib/mentionInsertion';
import { onMentionRequest } from '../../lib/mentionRequest';
import { flattenMentionSections, type MentionSection } from '../../lib/mentionSections';
import {
  PASTED_TEXT_ATTACHMENT_NAME,
  shouldCreatePastedTextAttachment,
} from '../../lib/pastedText';
import { pillsAfterThreadChange } from '../../lib/pillLifecycle';
import { useScopedAgentId } from '../../lib/useScopedAgentState';
import { composerToolbarButtonClass } from '../../lib/utils';
import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { useAgentStore } from '../../stores/chatStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useUserProfileStore } from '../../stores/userProfileStore';
import { sharepicHeading } from '../artifact-panel/panelKind';
import { ComposerAttachments } from '../assistant-ui/attachment';
import { SearchDepthToggle } from '../SearchDepthToggle';

import { AnimalModelPicker } from './AnimalModelPicker';
import { useChatDensity } from './chatDensityContext';
import { CloudFileBrowser, type CloudSelection, type CloudSourceHint } from './CloudFileBrowser';
import { ComposerMentionPills } from './ComposerMentionPills';
import { ComposerQueueList } from './ComposerQueueList';
import { ComposerToken } from './ComposerToken';
import { TOOL_ICONS } from './composerToolIcons';
import { FileMentionPopover } from './FileMentionPopover';
import { MentionPopover } from './MentionPopover';
import { PlusMenu } from './PlusMenu';
import { VorlagenMentionPopover } from './VorlagenMentionPopover';
import { WebMentionPopover } from './WebMentionPopover';

interface GrueneratorComposerProps {
  isRunning?: boolean;
  toolbarExtra?: React.ReactNode;
  onNavigate?: (path: string) => void;
  firstName?: string | null;
  placeholder?: string;
  /** What a screen reader calls the input; a Chatbot on a Website is not the Grünerator. */
  inputLabel?: string;
  disclaimer?: string;
  disclaimerCompact?: string;
  showMentions?: boolean;
  showPlusMenu?: boolean;
  /**
   * `upload` swaps the plus menu for a single „Datei anhängen“ button: for a surface where
   * modes, mentions and recipes have nothing to do (the site creator).
   */
  plusMenu?: 'full' | 'upload';
  showToolToggles?: boolean;
  showModelPicker?: boolean;
  /** Forwarded to ModelPicker for surfaces without a ChatSurfaceProvider
   * (e.g. NotebookChatProvider) so auto-mode resolves to the surface's
   * implicit thread mode. */
  insideAgent?: boolean;
  /** 'card' (default): textarea with toolbar row below. 'pill': slim
   * single-row composer — plus menu, input, model picker and send inline —
   * that grows with the textarea (workplace hero). */
  variant?: 'card' | 'pill';
  /** Render-prop slots for surface-specific UI. */
  slots?: {
    /** Far-left control, where the plus menu sits. Lets a surface that turns
     * the plus menu off still place a button in that position. */
    leading?: React.ReactNode;
    /** Above the input — selection chips, contextual hints. */
    aboveInput?: React.ReactNode;
    /** Below the input/toolbar — quick actions, status rows. */
    belowInput?: React.ReactNode;
    /** Right side, adjacent to the Send button. */
    sendAdornment?: React.ReactNode;
  };
  /**
   * Gate the send button on `useUserProfileStore.isHydrated`. Shows a spinner
   * until profile data (roles, etc.) is loaded. Use in web where roles must
   * be in the request payload from the first message; off by default so
   * mobile/desktop without a hydration bridge are unaffected.
   */
  requireProfileHydration?: boolean;
  /** Turns substantial plain-text clipboard pastes into a compact reference card.
   * Explicit opt-in keeps search and notebook surfaces on their existing request paths. */
  enablePastedTextAttachments?: boolean;
  /**
   * Turns the composer into a search field: Enter and the submit button hand
   * the text here instead of sending it to the model, and the button shows a
   * magnifier (notebook „Manuell“).
   */
  onSearchSubmit?: (text: string) => void;
  /**
   * Like `onSearchSubmit`, but the button stays the send arrow: the text is
   * handed here instead of into this thread (notebook start page → new tab).
   */
  onChatSubmit?: (text: string) => void;
  /**
   * Visible line under the composer that says what sending does when it is
   * not the usual reply in place (the notebook start page opens a new tab).
   * Input and submit button point at it via `aria-describedby`, so the change
   * of context is announced before it happens (WCAG 3.2.2).
   */
  submitHint?: string;
  /**
   * Replaces the combined @-list with the surface's own (the notebook offers
   * only recipes). Picking strips the typed `@…` and hands the item here —
   * no pill, no text, no store write. Works with `showMentions={false}`.
   */
  mentionSource?: {
    sections: (query: string) => MentionSection[];
    onSelect: (mentionable: Mentionable) => void;
  };
  /**
   * For pages anyone can open (Chatbot, Grün-O-Mat): the account's agents,
   * recipes, boards etc. are not loaded for `@`. Not derived from
   * `showMentions`, because `mentionSource` still needs them.
   */
  publicSurface?: boolean;
}

const ROUND_BTN_BASE =
  'flex items-center justify-center rounded-full transition-[background-color,color,transform,opacity]';
const roundBtnSize = (isCompact: boolean) => (isCompact ? 'm-1.5 h-7 w-7' : 'm-2 h-8 w-8');

function SearchDepthToggleSlot() {
  // The rule lives in `showsSearchDepth` (shared with mobile), not here — see
  // the note there on why the control is search-route only.
  const selectedAgentId = useScopedAgentId();
  if (!showsSearchDepth(selectedAgentId)) return null;
  return <SearchDepthToggle />;
}

function SendButton({
  requireProfileHydration,
  hasPillMentions,
  onBeforeSend,
  onSendWithPillMentions,
  title,
}: {
  requireProfileHydration?: boolean;
  hasPillMentions?: boolean;
  onBeforeSend?: (e: SyntheticEvent) => void;
  onSendWithPillMentions?: () => void;
  /** Hover hint. Set while a run streams to explain that the turn is queued. */
  title?: string;
}) {
  const isCompact = useChatDensity() === 'compact';
  const isHydrated = useUserProfileStore((s) => s.isHydrated);
  // With pill mentions and an otherwise empty draft the primitive Send is
  // disabled (composer.canSend is false) — only then do we substitute our own
  // button. While something is genuinely blocking (attachment upload), text or
  // attachments are present, so this branch stays off and the primitive's
  // disabled logic keeps ruling.
  const emptyDraft = useAuiState(
    (s) => s.composer.text.trim() === '' && s.composer.attachments.length === 0
  );

  if (requireProfileHydration && !isHydrated) {
    return (
      <button
        type="button"
        disabled
        aria-label="Profil wird geladen"
        title="Profil wird geladen…"
        className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-primary-600 text-white opacity-30`}
      >
        <span className="block h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
      </button>
    );
  }

  if (hasPillMentions && emptyDraft) {
    return (
      <button
        type="button"
        onClick={onSendWithPillMentions}
        aria-label="Nachricht senden"
        title={title}
        className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-primary-600 text-white hover:bg-primary-600/90 active:scale-95`}
      >
        <ArrowUp className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
      </button>
    );
  }

  return (
    <ComposerPrimitive.Send
      // Runs BEFORE the primitive's internal send (composeEventHandlers), so
      // the pills — and a pinned connector — are already in the text when
      // send() reads the state. Always, not only with pills: this click never
      // reaches the form's onSubmit, the other place the draft is flushed.
      onClick={onBeforeSend}
      className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-primary-600 text-white enabled:hover:bg-primary-600/90 enabled:active:scale-95 disabled:opacity-30`}
      aria-label="Nachricht senden"
      title={title}
    >
      <ArrowUp className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
    </ComposerPrimitive.Send>
  );
}

/** A real submit button, unlike `ComposerPrimitive.Send`, whose click calls
 *  `send()` directly — the form's submit handler is where the text is caught. */
function TextSubmitButton({
  kind,
  describedBy,
}: {
  kind: 'search' | 'send';
  describedBy?: string | undefined;
}) {
  const isCompact = useChatDensity() === 'compact';
  const isEmpty = useAuiState((s) => s.composer.text.trim() === '');
  const iconClass = isCompact ? 'h-4 w-4' : 'h-5 w-5';
  return (
    <button
      type="submit"
      disabled={isEmpty}
      aria-label={kind === 'search' ? 'Suchen' : 'Nachricht senden'}
      aria-describedby={describedBy}
      className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-primary-600 text-white enabled:hover:bg-primary-600/90 enabled:active:scale-95 disabled:opacity-30`}
    >
      {kind === 'search' ? (
        <Search className={iconClass} strokeWidth={2.25} />
      ) : (
        <ArrowUp className={iconClass} />
      )}
    </button>
  );
}

function CancelButton() {
  const isCompact = useChatDensity() === 'compact';
  return (
    <ComposerPrimitive.Cancel
      className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-error text-white hover:bg-error/90 active:scale-95`}
      aria-label="Abbrechen"
    >
      <Square className={isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </ComposerPrimitive.Cancel>
  );
}

function DisabledSendButton({ title }: { title: string }) {
  const isCompact = useChatDensity() === 'compact';
  return (
    <button
      type="button"
      disabled
      aria-label="Nachricht senden"
      title={title}
      className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-primary-600 text-white opacity-30`}
    >
      <ArrowUp className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
    </button>
  );
}

function DictateButton() {
  const isCompact = useChatDensity() === 'compact';
  return (
    <ComposerPrimitive.Dictate
      className={`${roundBtnSize(isCompact)} flex items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-grey-100 hover:text-foreground active:bg-grey-200 dark:hover:bg-grey-800 dark:active:bg-grey-700`}
      aria-label="Diktat starten"
    >
      <Mic className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
    </ComposerPrimitive.Dictate>
  );
}

function StopDictationButton() {
  const isCompact = useChatDensity() === 'compact';
  return (
    <ComposerPrimitive.StopDictation
      className={`${roundBtnSize(isCompact)} ${ROUND_BTN_BASE} bg-error text-white animate-pulse hover:bg-error/90`}
      aria-label="Diktat beenden"
    >
      <Square className={isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </ComposerPrimitive.StopDictation>
  );
}

function ComposerVoiceToggle() {
  const isCompact = useChatDensity() === 'compact';
  const voiceState = useVoiceState();
  const { connect, disconnect } = useVoiceControls();
  const status = voiceState?.status.type;
  const isActive = status === 'running' || status === 'starting';
  const isStarting = status === 'starting';

  return (
    <AuiIf condition={(s) => s.thread.capabilities.voice}>
      <button
        type="button"
        onClick={() => (isActive ? disconnect() : connect())}
        aria-label={isActive ? 'Sprachsitzung beenden' : 'Sprachsitzung starten'}
        aria-pressed={isActive}
        className={cn(
          'flex items-center justify-center rounded-full transition-colors',
          isCompact ? 'm-1.5 h-7 w-7' : 'm-2 h-8 w-8',
          isActive
            ? 'bg-primary-600 text-white'
            : 'text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800',
          isStarting && 'animate-pulse'
        )}
      >
        <RiVoiceAiFill className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
      </button>
    </AuiIf>
  );
}

function ComposerButtons({
  isRunning,
  requireProfileHydration,
  hasPillMentions,
  onBeforeSend,
  onSendWithPillMentions,
  textSubmit,
  submitHintId,
}: {
  isRunning?: boolean;
  requireProfileHydration?: boolean;
  hasPillMentions?: boolean;
  onBeforeSend?: (e: SyntheticEvent) => void;
  onSendWithPillMentions?: () => void;
  textSubmit?: 'search' | 'send' | null;
  submitHintId?: string | undefined;
}) {
  const isDictating = useAuiState((s) => s.composer.dictation != null);
  const hasDictation = useAuiState((s) => s.thread.capabilities.dictation);
  const isEmpty = useAuiState((s) => s.composer.isEmpty);
  const canQueue = useAuiState((s) => s.thread.capabilities.queue);
  const peerRunning = useChatCollaborationContext()?.peerRunning === true;
  const threadRoutePending = useAgentStore((s) => s.threadRoutePending);
  const threadRouteError = useAgentStore((s) => s.threadRouteError);

  // The linked thread is still opening, or failed to: anything sent now would
  // land in a new thread instead (#5701).
  if (threadRoutePending) return <DisabledSendButton title="Chat wird geöffnet…" />;
  if (threadRouteError) return <DisabledSendButton title="Chat konnte nicht geladen werden" />;
  // Dictation now outranks the run: with a queue you may type (or dictate) the
  // next turn while one is still streaming, so a live dictation must keep its
  // stop button instead of being replaced by the run's cancel button.
  if (isDictating) return <StopDictationButton />;
  // A teammate's answer is running here: only its sender may stop it.
  if (isRunning && peerRunning) {
    return (
      <DisabledSendButton title="Gerade entsteht schon eine Antwort in diesem Chat. Warte kurz, bis sie fertig ist." />
    );
  }
  if (isRunning && !canQueue) return <CancelButton />;
  if (isRunning) {
    // Send joins cancel only once there is something to queue — an empty draft
    // would otherwise park a greyed-out primary button next to the red stop,
    // which reads as broken rather than as "type to queue".
    const hasDraft = !isEmpty || hasPillMentions === true;
    return (
      <>
        {hasDraft && (
          <SendButton
            requireProfileHydration={requireProfileHydration}
            hasPillMentions={hasPillMentions}
            onBeforeSend={onBeforeSend}
            onSendWithPillMentions={onSendWithPillMentions}
            title="Wird gesendet, sobald die aktuelle Antwort fertig ist"
          />
        )}
        {/* Cancel sits last so it keeps the corner position it holds today. */}
        <CancelButton />
      </>
    );
  }
  if (hasDictation && isEmpty && !hasPillMentions) return <DictateButton />;
  if (textSubmit) return <TextSubmitButton kind={textSubmit} describedBy={submitHintId} />;
  return (
    <SendButton
      requireProfileHydration={requireProfileHydration}
      hasPillMentions={hasPillMentions}
      onBeforeSend={onBeforeSend}
      onSendWithPillMentions={onSendWithPillMentions}
    />
  );
}

interface MentionState {
  visible: boolean;
  mode: 'functions' | 'datei' | 'cloud' | 'vorlagen' | 'web';
  /** Bei `mode: 'cloud'`: welche Ablage der Browser vorwählt. */
  cloudSource?: CloudSourceHint;
  query: string;
  selectedIndex: number;
  anchorRect: { x: number; y: number } | null;
  mentionStart: number;
}

const INITIAL_MENTION_STATE: MentionState = {
  visible: false,
  mode: 'functions',
  query: '',
  selectedIndex: 0,
  anchorRect: null,
  mentionStart: -1,
};

/** How often a continuously changing draft re-announces typing. */
const TYPING_REFRESH_MS = 2000;

const COMPOSER_CORNERS = ['bottom-left', 'bottom-right'] as const;

/** Keeps the artifact placeholder on one line; the panel header shows the full title. */
const PLACEHOLDER_TITLE_MAX = 28;
function shortTitle(title: string): string {
  return title.length > PLACEHOLDER_TITLE_MAX
    ? `${title.slice(0, PLACEHOLDER_TITLE_MAX - 1).trimEnd()}…`
    : title;
}

/** Kurzfassung des KI-Hinweises (Art. 50 Abs. 4 KI-VO), auch für Startflächen neben dem Composer. */
export const AI_DISCLAIMER_COMPACT = 'KI-Ergebnisse vor der Veröffentlichung prüfen.';

export const GrueneratorComposer = memo(function GrueneratorComposer({
  isRunning,
  toolbarExtra,
  onNavigate,
  firstName,
  placeholder,
  inputLabel = getMessageInputLabel(),
  disclaimer = 'KI-generierte Ergebnisse vor der Veröffentlichung prüfen — sie können fehlerhaft, unvollständig oder irreführend sein.',
  disclaimerCompact = AI_DISCLAIMER_COMPACT,
  showMentions = true,
  showPlusMenu = true,
  plusMenu = 'full',
  showToolToggles = true,
  showModelPicker = true,
  insideAgent = false,
  variant = 'card',
  slots,
  requireProfileHydration = false,
  enablePastedTextAttachments = false,
  onSearchSubmit,
  onChatSubmit,
  submitHint,
  mentionSource,
  publicSurface = false,
}: GrueneratorComposerProps) {
  const submitHintBaseId = useId();
  const submitHintId = submitHint ? submitHintBaseId : undefined;
  const onTextSubmit = onSearchSubmit ?? onChatSubmit;
  const textSubmit = onSearchSubmit ? 'search' : onChatSubmit ? 'send' : null;
  const composerAreaRef = useRef<HTMLDivElement>(null);
  const aui = useAui();
  const composerRuntime = aui.composer;
  const isCompact = useChatDensity() === 'compact';
  const canQueue = useAuiState((s) => s.thread.capabilities.queue);
  const isMobile = useIsMobile();
  const activeArtifactTitle = useSharepicLiveStore((s) =>
    s.activeVariant
      ? sharepicHeading(s.activeVariant, s.activeVariant.pages?.length ? 'Karussell' : 'Sharepic')
          .title
      : null
  );
  const editableArtifactTitle = useArtifactLiveStore((s) => {
    const a = s.activeArtifact;
    return a && (a.type === 'document' || a.type === 'html' || a.type === 'svg') ? a.title : null;
  });
  const openTitle = activeArtifactTitle ?? editableArtifactTitle;
  const markedPage = useSharepicLiveStore((s) => s.markedRegion?.page ?? null);
  const effectivePlaceholder =
    placeholder ??
    (openTitle
      ? `Änderung an „${shortTitle(openTitle)}“ beschreiben …`
      : isMobile
        ? 'Schreibe...'
        : `${getProductName()} schreiben…`);
  const isMistral = useAgentStore((s) => s.selectedProvider === 'mistral');
  const pinnedConnector = useAgentStore((s) => s.pinnedConnector);
  const setPinnedConnector = useAgentStore((s) => s.setPinnedConnector);
  const enabledTools = useAgentStore((s) => s.enabledTools);
  const toggleTool = useAgentStore((s) => s.toggleTool);
  // Set while /chat/<slug> is still opening its thread, or after it failed to
  // load (the retry banner is up); main is the draft or lacks its history, so
  // typing or sending would start a new thread or continue without it (#5701).
  // The input's autoFocus re-runs once `disabled` drops.
  const threadNotOpen = useAgentStore((s) => s.threadRoutePending || s.threadRouteError);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);
  const [mention, setMention] = useState<MentionState>(INITIAL_MENTION_STATE);
  // Function/agent mentions picked from the popover or plus menu live here as
  // chips ("pills") instead of raw `@websuche` text in the textarea. At send
  // time they are flushed back into the text as durable mention tokens, so
  // parsing, routing, persistence and the message-bubble chips all agree on one
  // text (see buildMentionPrefix).
  const [pillMentions, setPillMentions] = useState<Mentionable[]>([]);
  const pillMentionsRef = useRef(pillMentions);
  pillMentionsRef.current = pillMentions;

  // Switching INTO a thread starts the composer from a clean slate; landing on
  // the draft keeps what the user already picked (see pillsAfterThreadChange —
  // the flip to null is what ate the mention on /start).
  const currentThreadId = useAgentStore((s) => s.currentThreadId);
  useEffect(() => {
    setPillMentions((prev) => pillsAfterThreadChange(prev, currentThreadId));
  }, [currentThreadId]);

  // `interactive-widget=resizes-visual` (apps/web/index.html) keeps the layout
  // viewport at full height when the on-screen keyboard opens, so no `dvh` box
  // and no flex column notices it. This publishes the keyboard height as
  // `--mobile-keyboard-offset` on `:root`; the surfaces that own the composer's
  // bottom edge shrink themselves by it.
  useMobileKeyboardOffset(textareaRef);

  // Auf dem Handy klebt der Composer an der unteren Kante, und sein
  // Senden-/Stop-Knopf sitzt genau dort, wo der Feedback-Button verankert ist.
  // Gemessen statt deklariert, weil die Höhe am Inhalt hängt (bis zu 6 Zeilen,
  // Anhänge, umbrechende Mention-Pills). Auf breiten Schirmen endet der
  // zentrierte `max-w-3xl`-Composer weit vor der Ecke und meldet von selbst
  // nichts an — ebenso in Dialogen und Einstellungen, die denselben Composer
  // mitten auf der Seite zeigen.
  useMeasuredCornerReservation(composerAreaRef, {
    corner: COMPOSER_CORNERS,
    axis: 'vertical',
  });

  // Composer mount drives lazy fetching of mentionable data (custom agents,
  // boards, docs). The query is deduplicated across consumers via React Query.
  useMentionablesQuery(!publicSurface);

  // AUI's file-input handler validates against the adapter's `accept` list and
  // throws a raw English error before our adapter's add() runs. Subscribe to
  // the structured event so the user sees a clean German toast instead.
  useAuiEvent('composer.attachmentAddError', handleAttachmentAddError);

  const dismissPopover = useCallback(() => setMention(INITIAL_MENTION_STATE), []);

  const removePillMention = useCallback((m: Mentionable) => {
    setPillMentions((prev) => prev.filter((p) => mentionableKey(p) !== mentionableKey(m)));
    // A skill pill carries its per-turn prompt fragment via the store — removing
    // the chip must also drop that, or the skill would still fire invisibly.
    if (m.category === 'skill' && useAgentStore.getState().activeSkillMention === m.mention) {
      useAgentStore.getState().setActiveSkillMention(null);
    }
  }, []);

  /** Rewrite the draft to `@mention… <text> @connector` and clear the chips.
   *  Must run synchronously before whatever triggers composer.send() reads the
   *  state. The pinned connector stays pinned — it scopes every message. */
  const flushPillMentions = useCallback(() => {
    const pills = pillMentionsRef.current;
    const text = composerRuntime.getState().text;
    const withPills =
      pills.length === 0
        ? text
        : text.length > 0
          ? `${buildMentionPrefix(pills)} ${text}`
          : `${buildMentionPrefix(pills)} `;
    const next = withPinnedConnectorToken(withPills, useAgentStore.getState().pinnedConnector);
    if (next !== text) composerRuntime.setText(next);
    if (pills.length > 0) setPillMentions([]);
  }, [composerRuntime]);

  /** Explicit send for the pills-only case: with an empty draft, canSend is
   *  false, so the primitive Send/Root submit path is inert — flush first,
   *  then send the now non-empty draft ourselves. */
  const sendWithPillMentions = useCallback(() => {
    flushPillMentions();
    if (!answerOpenCard(aui)) composerRuntime.send();
  }, [aui, composerRuntime, flushPillMentions]);

  /** Before the primitive's own send, on Enter and on the button alike:
   *  preventDefault skips it. A turn waiting on a card takes the draft as the
   *  answer; sent as a message of its own, it would be refused and lost. */
  const beforeSend = useCallback(
    (e: SyntheticEvent) => {
      if (!composerRuntime.getState().canSend) return;
      flushPillMentions();
      if (answerOpenCard(aui)) e.preventDefault();
    },
    [aui, composerRuntime, flushPillMentions]
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLTextAreaElement>) => {
      if (!enablePastedTextAttachments) return;

      const clipboard = event.clipboardData;
      // Substantial text wins over clipboard FILES on purpose. Word, PDF
      // viewers and website copies put a bitmap RENDER of the copied text next
      // to `text/plain`, and the previous "any file → native paste" early
      // return turned such a paste into an IMAGE upload (live 12.08.2026: a
      // pasted role-definition prompt arrived as "hochgeladenes Bild" and got
      // described instead of executed). Genuine image pastes are unaffected —
      // screenshots and copied images carry no qualifying text, and a real
      // file paste's text flavor is at most a short path — so those still fall
      // through to assistant-ui's native file/image-paste behaviour.
      const text = clipboard.getData('text/plain');
      if (!shouldCreatePastedTextAttachment(text)) return;

      event.preventDefault();
      const file = new File([text], PASTED_TEXT_ATTACHMENT_NAME, { type: 'text/plain' });
      void composerRuntime.addAttachment(file);
    },
    [composerRuntime, enablePastedTextAttachments]
  );

  const handleSelect = useCallback(
    (mentionable: Mentionable) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      if (mentionSource) {
        if (mention.mentionStart >= 0) {
          const currentText = composerRuntime.getState().text;
          const before = currentText.slice(0, mention.mentionStart);
          const after = currentText.slice(textarea.selectionStart);
          composerRuntime.setText(`${before}${after}`);
          requestAnimationFrame(() => {
            textarea.setSelectionRange(before.length, before.length);
            textarea.focus();
          });
        }
        mentionSource.onSelect(mentionable);
        dismissPopover();
        return;
      }

      // When user selects the @datei trigger, switch to file browser mode
      if (mentionable.type === 'document' && mentionable.identifier === 'datei-trigger') {
        setMention((prev) => ({ ...prev, mode: 'datei' }));
        return;
      }

      // When user selects the @docs trigger, also open the unified file/doc picker
      if (mentionable.type === 'doc' && mentionable.identifier === 'docs-picker-trigger') {
        setMention((prev) => ({ ...prev, mode: 'datei' }));
        return;
      }

      // When user selects the @wolke trigger, swap to the Wolke file picker
      if (mentionable.type === 'wolke') {
        // Strip the in-progress "@wolk…" trigger from the textarea — the picker
        // inserts one @wolke:<token> per chosen file via handleCloudSelect.
        if (mention.mentionStart >= 0) {
          const currentText = composerRuntime.getState().text;
          const before = currentText.slice(0, mention.mentionStart);
          const after = currentText.slice(textarea.selectionStart);
          composerRuntime.setText(`${before}${after}`);
          requestAnimationFrame(() => {
            const pos = before.length;
            textarea.setSelectionRange(pos, pos);
          });
        }
        setMention((prev) => ({
          ...prev,
          mode: 'cloud',
          cloudSource: 'wolke',
          visible: true,
          mentionStart: -1,
        }));
        return;
      }

      // When user selects the @connect trigger, swap to the connected-account picker
      if (mentionable.type === 'connect') {
        // Strip the in-progress "@conn…" trigger from the textarea — the picker
        // inserts one @connect:<token> per chosen file via handleCloudSelect.
        if (mention.mentionStart >= 0) {
          const currentText = composerRuntime.getState().text;
          const before = currentText.slice(0, mention.mentionStart);
          const after = currentText.slice(textarea.selectionStart);
          composerRuntime.setText(`${before}${after}`);
          requestAnimationFrame(() => {
            const pos = before.length;
            textarea.setSelectionRange(pos, pos);
          });
        }
        setMention((prev) => ({
          ...prev,
          mode: 'cloud',
          cloudSource: 'drive',
          visible: true,
          mentionStart: -1,
        }));
        return;
      }

      // When user selects the @vorlagen trigger, swap to the Vorlagen picker.
      if (mentionable.type === 'vorlagen') {
        if (mention.mentionStart >= 0) {
          const currentText = composerRuntime.getState().text;
          const before = currentText.slice(0, mention.mentionStart);
          const after = currentText.slice(textarea.selectionStart);
          composerRuntime.setText(`${before}${after}`);
          requestAnimationFrame(() => {
            const pos = before.length;
            textarea.setSelectionRange(pos, pos);
          });
        }
        setMention((prev) => ({ ...prev, mode: 'vorlagen', visible: true, mentionStart: -1 }));
        return;
      }

      // When user selects the @link trigger, swap to the URL input popover
      if (mentionable.type === 'webpage') {
        if (mention.mentionStart >= 0) {
          const currentText = composerRuntime.getState().text;
          const before = currentText.slice(0, mention.mentionStart);
          const after = currentText.slice(textarea.selectionStart);
          composerRuntime.setText(`${before}${after}`);
          requestAnimationFrame(() => {
            const pos = before.length;
            textarea.setSelectionRange(pos, pos);
          });
        }
        setMention((prev) => ({ ...prev, mode: 'web', visible: true, mentionStart: -1 }));
        return;
      }

      // Everything else (agents, skills, tools, notebooks, boards, sheets,
      // docs, MCP servers) becomes a chip instead of `@websuche` text: strip
      // the typed trigger, keep only the promptTemplate in the draft, and park
      // the mention itself in pillMentions until send.
      const currentText = composerRuntime.getState().text;
      const caretPosition =
        mention.mentionStart >= 0 ? textarea.selectionStart : currentText.length;
      const { newText, cursorPosition } = computePillMentionInsertion(
        currentText,
        mentionable,
        mention.mentionStart,
        caretPosition
      );

      // Skill mentions activate a per-turn prompt fragment on the backend.
      // Capture the mention key in the chat store so the next request includes it.
      // A textform's `identifier` IS its row id (`textformToMentionable`) — carry
      // it as `activeRecipeId` so the backend can resolve by id instead of by
      // mention; every other skill (system skill, custom prompt) passes `null`.
      if (mentionable.category === 'skill') {
        useAgentStore
          .getState()
          .setActiveSkillMention(
            mentionable.mention,
            mentionable.type === 'textform' ? mentionable.identifier : null
          );
      }

      setPillMentions((prev) =>
        prev.some((p) => mentionableKey(p) === mentionableKey(mentionable))
          ? prev
          : [...prev, mentionable]
      );
      composerRuntime.setText(newText);
      dismissPopover();

      requestAnimationFrame(() => {
        textarea.setSelectionRange(cursorPosition, cursorPosition);
        textarea.focus();
      });
    },
    [composerRuntime, mention.mentionStart, dismissPopover, mentionSource]
  );

  // Rezept-Starter im leeren Chat wählen über dieselbe Auswahl wie das @-Menü.
  useEffect(() => onMentionRequest(handleSelect), [handleSelect]);

  const stripTriggerText = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea || mention.mentionStart < 0) return;
    const currentText = composerRuntime.getState().text;
    const before = currentText.slice(0, mention.mentionStart);
    const after = currentText.slice(textarea.selectionStart);
    composerRuntime.setText(`${before}${after}`);
  }, [composerRuntime, mention.mentionStart]);

  const handleDocumentSelect = useCallback(
    (doc: DocumentMention) => {
      registerDocumentSlug(doc.slug, doc);

      void composerRuntime.addAttachment(buildDocumentMentionAttachment(doc));

      stripTriggerText();
      dismissPopover();
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [composerRuntime, dismissPopover, stripTriggerText]
  );

  const handleCollabDocSelect = useCallback(
    (doc: CollabDocSelection) => {
      void composerRuntime.addAttachment(buildCollabDocAttachment(doc));

      stripTriggerText();
      dismissPopover();
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [composerRuntime, dismissPopover, stripTriggerText]
  );

  const handleCloudSelect = useCallback(
    (picked: CloudSelection) => {
      for (const f of picked.wolke) {
        void composerRuntime.addAttachment(buildWolkeAttachment(f));
      }
      for (const f of picked.connect) {
        void composerRuntime.addAttachment(buildConnectAttachment(f));
      }
      dismissPopover();
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [composerRuntime, dismissPopover]
  );

  const handleWebSelect = useCallback(
    (url: string) => {
      void composerRuntime.addAttachment(buildWebpageAttachment(url));
      dismissPopover();
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [composerRuntime, dismissPopover]
  );

  const handleVorlagenSelect = useCallback(
    (vorlage: SharepicVorlage) => {
      setPillMentions((prev) => [
        ...prev.filter((p) => p.type !== 'vorlagen'),
        vorlageToMentionable(vorlage),
      ]);
      dismissPopover();
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [dismissPopover]
  );

  // Selects the token's id, not the draft: a selector returning the text would
  // re-render this whole composer — the plus menu and every button — on every
  // keystroke. The id is a primitive that only changes when a token appears.
  const pendingVorlageId = useAuiState(
    (s) => liftVorlageToken(s.composer.text)?.vorlage.id ?? null
  );
  useEffect(() => {
    if (!pendingVorlageId) return;
    const lifted = liftVorlageToken(composerRuntime.getState().text);
    if (!lifted) return;
    composerRuntime.setText(lifted.text);
    setPillMentions((prev) => [
      ...prev.filter((p) => p.type !== 'vorlagen'),
      vorlageToMentionable(lifted.vorlage),
    ]);
  }, [pendingVorlageId, composerRuntime]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      // Don't interfere when file/doc browser, wolke, connect, or vorlagen picker is open
      if (
        mention.mode === 'datei' ||
        mention.mode === 'cloud' ||
        mention.mode === 'vorlagen' ||
        mention.mode === 'web'
      )
        return;

      const textarea = e.target;
      const text = textarea.value;
      const caret = textarea.selectionStart;

      const detected = detectMention(text, caret);
      if (detected) {
        const coords = getCaretCoords(textarea, detected.mentionStart);
        setMention({
          visible: true,
          // Reset to the combined list: the state may still hold a picker mode
          // (datei/wolke/…) from a previous, now-edited-away mention.
          mode: 'functions',
          query: detected.query,
          selectedIndex: 0,
          anchorRect: coords,
          mentionStart: detected.mentionStart,
        });
        return;
      }

      dismissPopover();
    },
    [mention.mode, dismissPopover]
  );

  // Team chats show "X schreibt …" to the other members. `setTyping(true)` arms
  // a 3 s timer that publishes "stopped" (the pause detector), so a draft that
  // keeps changing refreshes it every 2 s — not on every key. An emptied
  // composer, a send and an unmount clear it.
  const collab = useChatCollaborationContext();
  const setTyping = collab?.setTyping;
  const typingSentAtRef = useRef<number | null>(null);
  const announceTyping = useCallback(
    (typing: boolean) => {
      const sentAt = typingSentAtRef.current;
      if (typing) {
        if (sentAt !== null && Date.now() - sentAt < TYPING_REFRESH_MS) return;
        typingSentAtRef.current = Date.now();
      } else {
        if (sentAt === null) return;
        typingSentAtRef.current = null;
      }
      setTyping?.(typing);
    },
    [setTyping]
  );
  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      announceTyping(e.target.value.length > 0);
      if (showMentions || mentionSource) handleChange(e);
    },
    [announceTyping, showMentions, mentionSource, handleChange]
  );
  const draftEmpty = useAuiState((s) => s.composer.text === '');
  useEffect(() => {
    if (draftEmpty || isRunning) announceTyping(false);
  }, [draftEmpty, isRunning, announceTyping]);
  useEffect(() => () => announceTyping(false), [announceTyping]);

  const inputHistory = unstable_useComposerInputHistory();

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (!mention.visible) {
        // ArrowUp on an empty draft recalls earlier messages of this thread,
        // like a shell. Only reached with our mention popover closed: the hook
        // yields to assistant-ui's own trigger popover, but ours is a separate
        // component it cannot see. A search field has no history to recall.
        if (!onTextSubmit) inputHistory.onKeyDown(e);
        if (pillMentionsRef.current.length === 0) return;
        const state = composerRuntime.getState();
        // Enter on a pills-only draft: the primitive's Enter→submit path is
        // inert (canSend false on empty text), so send explicitly. Non-empty
        // drafts keep the normal path — the Root onSubmit flush covers them.
        // A running turn only blocks this when the thread cannot queue; with a
        // queue the send is what puts the draft in line. A search field never
        // sends — its Enter belongs to the Root onSubmit (onTextSubmit).
        if (
          !onTextSubmit &&
          e.key === 'Enter' &&
          !e.shiftKey &&
          !e.nativeEvent.isComposing &&
          (!isRunning || canQueue) &&
          state.text.trim() === '' &&
          state.attachments.length === 0
        ) {
          e.preventDefault();
          sendWithPillMentions();
          return;
        }
        // Backspace at the very start of the draft eats the last pill,
        // mirroring how deleting into typed `@websuche ` text behaves.
        const textarea = e.currentTarget;
        if (e.key === 'Backspace' && textarea.selectionStart === 0 && textarea.selectionEnd === 0) {
          e.preventDefault();
          const last = pillMentionsRef.current[pillMentionsRef.current.length - 1];
          if (last) removePillMention(last);
        }
        return;
      }

      // In datei/docs mode, only handle Escape (cmdk handles arrow keys internally).
      // Enter is swallowed so the textarea doesn't submit the form while the picker
      // is open — the user must select via the picker or dismiss with Escape first.
      if (
        mention.mode === 'datei' ||
        mention.mode === 'cloud' ||
        mention.mode === 'vorlagen' ||
        mention.mode === 'web'
      ) {
        if (e.key === 'Escape') {
          e.preventDefault();
          dismissPopover();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
        }
        return;
      }

      const filtered = mentionSource
        ? flattenMentionSections(mentionSource.sections(mention.query))
        : getFilteredMentionables(mention.query);
      if (filtered.length === 0) return;

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setMention((prev) => ({
            ...prev,
            selectedIndex: (prev.selectedIndex + 1) % filtered.length,
          }));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setMention((prev) => ({
            ...prev,
            selectedIndex: (prev.selectedIndex - 1 + filtered.length) % filtered.length,
          }));
          break;
        case 'Enter':
        case 'Tab': {
          e.preventDefault();
          // The list can shrink under a held index while `mentionableSync`
          // refills it; picking nothing beats picking the wrong row.
          const picked = filtered[mention.selectedIndex];
          if (picked) handleSelect(picked);
          break;
        }
        case 'Escape':
          e.preventDefault();
          dismissPopover();
          break;
        default:
          break;
      }
    },
    [
      mention.visible,
      mention.mode,
      mention.query,
      mention.selectedIndex,
      handleSelect,
      dismissPopover,
      onTextSubmit,
      composerRuntime,
      isRunning,
      canQueue,
      sendWithPillMentions,
      removePillMention,
      inputHistory,
      mentionSource,
    ]
  );

  const openFilePicker = useCallback(() => {
    uploadRef.current?.click();
  }, []);

  // A transition, so the plus menu closes in the click's frame and the picker
  // renders after it. Synchronously, both landed in one task — menu teardown,
  // a composer re-render and the panel's positioning, each forcing layout —
  // and the click took ~33 ms in the production build (a dropped frame).
  const handlePlusMenuOpenFileBrowser = useCallback(() => {
    startTransition(() => {
      setMention((prev) => ({ ...prev, mode: 'datei', visible: true, mentionStart: -1 }));
    });
  }, []);

  // Stable, so `PlusMenu`'s memo holds: an inline arrow here was a new prop on
  // every composer render and re-rendered the whole menu with it.
  const handleOpenSkillsPage = useCallback(
    () => onNavigate?.(getRecipeLibraryPath()),
    [onNavigate]
  );

  const isPill = variant === 'pill';

  const hiddenUploadButton = (
    <ComposerPrimitive.AddAttachment asChild>
      <button ref={uploadRef} className="hidden" aria-hidden="true" />
    </ComposerPrimitive.AddAttachment>
  );

  const plusMenuNode = !showPlusMenu ? null : plusMenu === 'upload' ? (
    <button
      type="button"
      aria-label="Datei anhängen"
      title="Datei anhängen"
      className={composerToolbarButtonClass(isCompact)}
      onClick={openFilePicker}
    >
      <Paperclip className={isCompact ? 'h-4 w-4 stroke-[1.5px]' : 'h-5 w-5 stroke-[1.5px]'} />
    </button>
  ) : (
    <PlusMenu
      onInsertMention={handleSelect}
      onOpenFileBrowser={handlePlusMenuOpenFileBrowser}
      onUploadFromDevice={openFilePicker}
      includeModes={showToolToggles}
      insideAgent={insideAgent}
      firstName={firstName ?? null}
      {...(onNavigate ? { onNavigate, onOpenSkillsPage: handleOpenSkillsPage } : {})}
    />
  );

  // Sticky connector chip (web-only for now): a compact INLINE token at the
  // start of the input line (ChatGPT-style), with the connector's real brand
  // logo. The × unpins. Rendered inside the input row below.
  const pinnedConnectorChip = pinnedConnector ? (
    <ComposerToken
      icon={connectorBrandIcon(pinnedConnector.label) ?? Plug}
      brandColor={mcpBrandColor(pinnedConnector.label)}
      label={pinnedConnector.label}
      removeLabel={`${pinnedConnector.label} lösen`}
      onRemove={() => setPinnedConnector(null)}
    />
  ) : null;

  // „Bereich markieren“: the drawn rectangle rides on the next message only.
  const markedRegionChip =
    markedPage != null ? (
      <ComposerToken
        icon={Scan}
        label={`Markierung: Folie ${markedPage + 1}`}
        removeLabel="Markierung entfernen"
        onRemove={() => useSharepicLiveStore.getState().setMarkedRegion(null)}
      />
    ) : null;

  // A switched-off search toggle holds for every message and thread until the
  // page reloads, and the only other place it shows is inside the plus menu —
  // so name it here, with the × switching it back on. Switches at their
  // default stay invisible.
  const disabledToolChips = showToolToggles
    ? COMPOSER_TOOLS.flatMap((tool) =>
        tool.kind === 'toggle' && enabledTools[tool.key] === false
          ? [
              <ComposerToken
                key={tool.key}
                icon={TOOL_ICONS[tool.icon]}
                label={`Ohne ${tool.label}`}
                removeLabel={`${tool.label} wieder einschalten`}
                onRemove={() => toggleTool(tool.key)}
              />,
            ]
          : []
      )
    : null;

  const modelPickerNode = <>{showModelPicker ? <AnimalModelPicker /> : null}</>;

  const composerInput = (
    <ComposerPrimitive.Input
      ref={textareaRef}
      autoFocus={typeof window !== 'undefined' && !window.matchMedia('(pointer: coarse)').matches}
      placeholder={effectivePlaceholder}
      // Stable name: the placeholder disappears on input and differs on mobile.
      aria-label={inputLabel}
      aria-describedby={submitHintId}
      disabled={threadNotOpen}
      // Phones have no Shift+Enter: there Enter breaks the line and the send
      // button sends. Desktop keeps Enter = send, Shift+Enter = new line.
      unstable_insertNewlineOnTouchEnter
      minRows={1}
      // Capped by the visible viewport, not a row count: a fixed 8 rows hid most
      // of a pasted long prompt behind a scrollbar even on a tall screen. The
      // keyboard offset is subtracted because `dvh` ignores the mobile keyboard.
      // Compact panels shorter than the window declare `container-type: size`
      // so `cqh` caps the composer to the panel; elsewhere `cqh` falls back to
      // the viewport.
      className={
        isPill
          ? 'max-h-[calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.4)] min-h-0 w-full min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-3 text-foreground max-sm:order-first max-sm:basis-full max-sm:px-2.5 max-sm:pb-1 text-base outline-none placeholder:text-foreground-muted'
          : isCompact
            ? 'max-h-[min(calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.3),40cqh)] min-h-0 w-full flex-grow resize-none overflow-y-auto bg-transparent px-3 pt-2 pb-1.5 text-[13px] text-foreground outline-none placeholder:text-foreground-muted'
            : 'max-h-[calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.4)] min-h-0 w-full flex-grow resize-none overflow-y-auto bg-transparent px-5 pt-3.5 pb-2.5 text-base text-foreground outline-none placeholder:text-foreground-muted'
      }
      onChange={handleInputChange}
      // Not gated on showMentions: the pill handling (Enter/Backspace) must
      // also work on surfaces whose pills come from the plus menu only. The
      // popover branches inside are inert there (mention.visible stays false).
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    />
  );

  return (
    <div
      ref={composerAreaRef}
      className="px-[var(--thread-inline,1rem)] pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:px-[var(--thread-inline,1.5rem)] sm:pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-[var(--thread-inline,2rem)]"
    >
      <ComposerPrimitive.Root
        // Runs before the Root's internal submit handler (composeEventHandlers),
        // so an Enter-submitted draft carries the pills when send() reads it.
        // Guarded on canSend: when the submit will be a no-op (attachment still
        // uploading), the pills must not be dumped into the text either.
        onSubmit={(e) => {
          // preventDefault skips the Root's own send (composeEventHandlers).
          if (threadNotOpen) {
            e.preventDefault();
            return;
          }
          if (onTextSubmit) {
            // preventDefault skips the Root's own send (composeEventHandlers).
            e.preventDefault();
            const text = composerRuntime.getState().text.trim();
            if (text) onTextSubmit(text);
            return;
          }
          beforeSend(e);
        }}
        className={cn(
          'composer-root relative mx-auto flex w-full max-w-3xl flex-col border bg-white transition-shadow dark:bg-surface',
          // The keyboard-focus indicator. The composer had none: the textarea
          // carries an unconditional `outline-none` (see below), and the app's
          // global `:focus-visible` ring lives in the `legacy` layer, which
          // Tailwind's `utilities` layer outranks. What was left was a shadow
          // stepping up one size — a blur difference, not a contrast one, so it
          // could not meet the 3:1 that WCAG 1.4.11 asks of a focus indicator.
          //
          // `outline`, not a ring: `box-shadow` is dropped entirely under
          // `forced-colors: active` (Windows-Kontrastmodus), where this surface
          // already loses its tint. An outline survives — the system recolours
          // it and keeps drawing it — so the one property covers both cases and
          // needs no `@media` companion.
          //
          // `has-[textarea:focus]` rather than `focus-within`: the toolbar
          // buttons inside carry their own ring from the global rule, and
          // outlining the whole capsule while tabbing through them would read as
          // noise. What a person means by "the composer has focus" is the text
          // field.
          //
          // `kbd:` in front of it, because :focus was never the whole story: the
          // CSS spec exempts text entry from the mouse-click rule, so a textarea
          // matches :focus AND :focus-visible when clicked into. Swapping one for
          // the other changes nothing here — only the input modality does. See
          // focusModality.ts.
          //
          // Two colours because no single one clears 3:1 on both grounds. Light:
          // primary-600 (#316049) at 7.2:1 on white and 6.3:1 on the glow band's
          // strongest tint. Dark: primary-300 (#8AC9B0) at 8.0:1 on the page and
          // 7.0:1 on the composer's own fill. The app's usual ring colour,
          // primary-500, drops to ~3.2:1 against the band — it was chosen for
          // plain surfaces, not for a tinted one.
          'kbd:has-[textarea:focus]:outline-2 kbd:has-[textarea:focus]:outline-offset-2',
          'kbd:has-[textarea:focus]:outline-primary-600 dark:kbd:has-[textarea:focus]:outline-primary-300',
          // Design v2: the pill keeps its resting border/shadow on focus.
          //
          // 1.875rem is half the composer's resting one-row height, so the shape
          // is a true pill while it's one row — but stays a rounded rect once an
          // attachment tile or extra text rows make it taller. `rounded-full`
          // would keep tracking half the GROWN height (86px at one image tile)
          // and sweep the corner arc straight across the tile.
          isPill
            ? 'rounded-[1.875rem] shadow-md focus-within:shadow-lg dark:shadow-sm'
            : 'rounded-3xl shadow-lg focus-within:border-primary/30 focus-within:shadow-xl dark:shadow-sm dark:focus-within:shadow-md',
          // The Mistral brand border reads as a focus ring on the slim pill —
          // card layout only.
          //
          // Otherwise the border colour comes from a variable, not from the
          // token directly: a surface that supplies its own tinted ground under
          // the composer (the chat backgrounds, the thread's glow band) sets
          // `--chat-composer-border: transparent` and the fill alone separates
          // it — which is how the app draws it. Surfaces that set nothing (the
          // notebook composer, /suche) fall back to the token and keep their
          // border, so this stays a per-surface decision rather than a prop
          // threaded through four call sites.
          isMistral && !isPill
            ? 'border-[#003399]'
            : 'border-[color:var(--chat-composer-border,var(--color-border))]'
        )}
      >
        <ComposerPrimitive.Quote
          className={cn(
            'mx-4 mt-4 flex items-start gap-2 rounded-r-lg border-l-4 border-primary/40 bg-primary/5',
            isCompact ? 'px-2.5 py-1.5 text-[13px]' : 'px-3 py-2 text-sm'
          )}
        >
          <ComposerPrimitive.QuoteText className="line-clamp-2 flex-1 italic text-foreground-muted" />
          <ComposerPrimitive.QuoteDismiss className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-foreground-muted hover:text-foreground">
            <X className="h-3 w-3" />
          </ComposerPrimitive.QuoteDismiss>
        </ComposerPrimitive.Quote>

        {/* Inset mirrors the input's horizontal padding per variant, so the
            tile's left edge lines up with the first character of the draft. */}
        <ComposerAttachments className={isPill ? 'mx-3.5' : isCompact ? 'mx-3' : 'mx-5'} />

        {/* Same inset as the attachment tiles, so waiting turns line up with
            the first character of the draft in every variant. */}
        <ComposerQueueList
          className={cn('mt-2', isPill ? 'mx-3.5' : isCompact ? 'mx-3' : 'mx-5')}
        />

        {slots?.aboveInput}

        {mentionSource ? (
          <MentionPopover
            sections={mentionSource.sections(mention.query)}
            query={mention.query}
            visible={mention.visible}
            onSelect={handleSelect}
            onDismiss={dismissPopover}
            selectedIndex={mention.selectedIndex}
            anchorRect={mention.anchorRect}
          />
        ) : null}
        {showMentions &&
          !mentionSource &&
          (mention.mode === 'datei' ? (
            <FileMentionPopover
              visible={mention.visible}
              onSelect={(s) =>
                s.kind === 'document' ? handleDocumentSelect(s.doc) : handleCollabDocSelect(s.doc)
              }
              onDismiss={dismissPopover}
              onUploadFile={openFilePicker}
              onOpenCloud={(cloudSource) =>
                setMention((prev) => ({ ...prev, mode: 'cloud', cloudSource, visible: true }))
              }
            />
          ) : mention.mode === 'cloud' ? (
            <CloudFileBrowser
              visible={mention.visible}
              initialSource={mention.cloudSource ?? 'wolke'}
              onSelect={handleCloudSelect}
              onDismiss={dismissPopover}
            />
          ) : mention.mode === 'vorlagen' ? (
            <VorlagenMentionPopover
              visible={mention.visible}
              onSelect={handleVorlagenSelect}
              onDismiss={dismissPopover}
            />
          ) : mention.mode === 'web' ? (
            <WebMentionPopover
              visible={mention.visible}
              onSelect={handleWebSelect}
              onDismiss={dismissPopover}
            />
          ) : (
            <MentionPopover
              query={mention.query}
              visible={mention.visible}
              onSelect={handleSelect}
              onDismiss={dismissPopover}
              selectedIndex={mention.selectedIndex}
              anchorRect={mention.anchorRect}
            />
          ))}

        {isPill ? (
          <div className="flex items-center gap-0.5 px-1.5 py-1 max-sm:flex-wrap">
            {hiddenUploadButton}
            {plusMenuNode}
            {slots?.leading}
            {/* Mobil eine eigene Zeile über der Eingabe, aus demselben Grund
                wie die Pills darunter; ab `sm` löst sich der Wrapper auf. */}
            {(pinnedConnectorChip ||
              markedRegionChip ||
              (disabledToolChips && disabledToolChips.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1 max-sm:order-first max-sm:basis-full max-sm:px-1 max-sm:pt-1.5 sm:contents">
                {pinnedConnectorChip}
                {markedRegionChip}
                {disabledToolChips}
              </div>
            )}
            {/* Bis `sm` nehmen die Pills per order/basis eine eigene Zeile über
                der Eingabezeile ein (wie in der Card-Variante) — inline ließen
                die shrink-0-Pills der Textarea nur wenige Zeichen Breite. */}
            <ComposerMentionPills
              mentions={pillMentions}
              onRemove={removePillMention}
              className="ml-0.5 max-sm:order-first max-sm:basis-full max-sm:px-1 max-sm:pt-1.5 sm:flex-nowrap sm:overflow-hidden"
            />
            {/* Bis `sm` steht die Eingabe allein in der ersten Zeile (per
                order/basis an der Textarea) und die Regler darunter — in
                einer Zeile mit Einstellungen, Antwortmodus und Senden blieb
                der Textarea auf dem Handy kaum ein Wort Breite. Der Spacer
                schiebt die Regler rechts der Einstellungen ans Ende. */}
            {composerInput}
            <span aria-hidden className="flex-1 sm:hidden" />
            {showToolToggles && <SearchDepthToggleSlot />}
            {toolbarExtra}
            {modelPickerNode}
            {slots?.sendAdornment}
            <ComposerButtons
              isRunning={isRunning}
              requireProfileHydration={requireProfileHydration}
              hasPillMentions={pillMentions.length > 0}
              onBeforeSend={beforeSend}
              onSendWithPillMentions={sendWithPillMentions}
              textSubmit={textSubmit}
              submitHintId={submitHintId}
            />
          </div>
        ) : (
          <>
            <ComposerMentionPills
              mentions={pillMentions}
              onRemove={removePillMention}
              className={isCompact ? 'mx-3 mt-2' : 'mx-5 mt-3'}
            />
            {composerInput}

            <div className="flex items-center justify-between px-2 pb-1">
              <div className="flex items-center gap-1">
                {hiddenUploadButton}
                {plusMenuNode}
                {slots?.leading}
                {pinnedConnectorChip}
                {markedRegionChip}
                {disabledToolChips}
                {showToolToggles && <SearchDepthToggleSlot />}
                {toolbarExtra}
              </div>
              <div className="flex min-w-0 items-center gap-0.5 [&>*:not(.tierwahl-trigger)]:shrink-0">
                {modelPickerNode}
                <ComposerVoiceToggle />
                {slots?.sendAdornment}
                <ComposerButtons
                  isRunning={isRunning}
                  requireProfileHydration={requireProfileHydration}
                  hasPillMentions={pillMentions.length > 0}
                  onBeforeSend={beforeSend}
                  onSendWithPillMentions={sendWithPillMentions}
                  textSubmit={textSubmit}
                  submitHintId={submitHintId}
                />
              </div>
            </div>
          </>
        )}
        {slots?.belowInput}
      </ComposerPrimitive.Root>
      {/* Erinnerungshinweis nach Art. 50 Abs. 4 KI-VO — er begründet die
          Ausnahme von der Kennzeichnungspflicht für KI-Text und muss deshalb an
          jedem Eingabefeld stehen, auch auf dem Telefon. Bis `sm` steht die
          Kurzfassung, damit der Hinweis über der Tastatur nicht drei Zeilen
          frisst; darüber die volle. */}
      {submitHint && (
        <p
          id={submitHintId}
          className={cn(
            'mt-1 text-center text-foreground-muted',
            isCompact ? 'text-[11px]' : 'text-xs'
          )}
        >
          {submitHint}
        </p>
      )}
      <p
        className={cn(
          'mt-1 text-center text-foreground-muted',
          isCompact ? 'text-[11px]' : 'text-xs'
        )}
      >
        <span className="sm:hidden">{disclaimerCompact}</span>
        <span className="hidden sm:inline">{isCompact ? disclaimerCompact : disclaimer}</span>
      </p>
    </div>
  );
});
