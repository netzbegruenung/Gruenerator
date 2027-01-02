import { ThreadPrimitive, useAui, useAuiState, useVoiceState } from '@assistant-ui/react';
import {
  ComposerProjectPicker,
  ComposerShellHandover,
  GrueneratorComposer,
  auiPromise,
  hasPendingHandoff,
  useAgentStore,
} from '@gruenerator/chat';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { IS_GRUENERATOR } from '../../../config/product';
import { useFirstName } from '../../../hooks/useFirstName';
import { ADOPT_OPEN_THREAD_STATE } from '../../chat/adoptOpenThread';
import { ComputerUseToggle } from '../../desktop/components/ComputerUseToggle';

import { COMPOSER_EXTRAS_ROW, chatInnerClass, type ChatInnerProps } from './chatInnerLayout';
import { NewFeaturesMenu } from './NewFeaturesMenu';

import type React from 'react';

import { isDesktopApp } from '@/utils/platform';

export function NavigateToChatOnSend() {
  const navigate = useNavigate();
  const location = useLocation();
  const isRunning = useAuiState((s) => s.optional.thread?.isRunning ?? false);
  const voiceState = useVoiceState();
  const hasNavigated = useRef(false);
  // On /chat itself the view-mode flip suffices (ChatPage renders the thread
  // and ChatThreadRouting upgrades the URL); navigating again would push a
  // duplicate history entry.
  const onChat = location.pathname.startsWith('/chat');

  const goToThread = useCallback(() => {
    useAgentStore.getState().setChatViewMode('thread');
    if (onChat) return;
    // Hand the running thread to /chat; ChatThreadRouting addresses it. This
    // side cannot: assistant-ui reports a freshly minted remoteId a commit
    // after initialize() resolves, so when `isRunning` flips main often still
    // looks like a draft. Navigating to bare /chat on that reading let the
    // router park on a fresh draft once the id did arrive — the message the
    // user had just sent vanished behind an empty page. The same state covers
    // a voice session, whose transcripts bypass the model adapter.
    void navigate('/chat', { state: ADOPT_OPEN_THREAD_STATE });
  }, [navigate, onChat]);

  // Voice sessions don't flip `threadRuntime.isRunning` because transcripts
  // bypass the model adapter. Without this hop, voice messages would be
  // appended to the runtime but never displayed (workplace has no Thread).
  const voiceActive =
    voiceState?.status.type === 'starting' || voiceState?.status.type === 'running';
  useEffect(() => {
    if (voiceActive && !hasNavigated.current) {
      hasNavigated.current = true;
      goToThread();
    }
  }, [voiceActive, goToThread]);

  useEffect(() => {
    if (isRunning && !hasNavigated.current) {
      hasNavigated.current = true;
      goToThread();
    }
    if (!isRunning && !voiceActive) {
      hasNavigated.current = false;
    }
  }, [isRunning, voiceActive, goToThread]);

  return null;
}

// Eine Projektseite kann lange offen stehen, bevor jemand schreibt.
const PROJECT_PICK_TTL_MS = 60 * 60_000;

interface ChatInnerReadyProps extends ChatInnerProps {
  /** Set while the composer shell still shows: fires once this composer holds its text. */
  onTakeOver?: (() => void) | undefined;
  /** Whose shell draft to take over, see `ComposerShell`. */
  surface: string;
}

const ChatInnerReady: React.FC<ChatInnerReadyProps> = ({
  projectId,
  teamShared = false,
  wide = false,
  variant = 'pill',
  besideProjectPicker,
  copy = false,
  onTakeOver,
  surface,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const firstName = useFirstName();
  const aui = useAui();
  const threadAvailable = aui.thread.source != null;
  const onChat = location.pathname.startsWith('/chat');

  const handleNavigate = useCallback((path: string) => navigate(path), [navigate]);
  const handleCreateProject = useCallback(() => navigate('/projekte?neu=1'), [navigate]);

  // The workplace composer is a "new chat" entry point — reset any agent/skill
  // context carried over from a previous session AND start a fresh thread so a
  // message sent from here never continues the last active chat. The runtime is
  // hoisted to the app root, so without switchToNewThread the composer stays
  // bound to the persisted currentThreadId (mirrors the /chat overview).
  const [threadSettled, setThreadSettled] = useState(false);
  useEffect(() => {
    // The first composer on the page already did this; a second reset would drop
    // what the person picked there in the meantime.
    if (copy) return;
    const hasPending = hasPendingHandoff(useAgentStore.getState());
    // On /chat the URL owns which thread is active — bare /chat means "draft",
    // and ChatThreadRouting establishes it. Switching from this mount effect too
    // cancelled whatever switch was in flight (assistant-ui's switches are
    // last-call-wins), and the hero remounts on every Back out of a thread, so a
    // quick click could land back here instead of on the thread. The only piece
    // still ours is the hand-off of queued content: AutoMessageSender lives in
    // the thread view, so flip to it. ChatPage already resets the agent context
    // for a bare /chat.
    if (onChat) {
      if (hasPending) useAgentStore.getState().setChatViewMode('thread');
      setThreadSettled(true);
      return;
    }
    // A pending message means another surface queued content for /chat; don't
    // clobber it by switching threads — that surface navigates to /chat itself.
    if (hasPending) {
      setThreadSettled(true);
      return;
    }
    useAgentStore.getState().resetChatContext();
    // The shell's text goes into the thread that is main after the switch.
    void auiPromise(aui.threads.switchToNewThread()).finally(() => setThreadSettled(true));
  }, [aui, onChat, copy]);

  // Projekt vorwählen, und beim Verlassen ohne Senden wieder abräumen: sonst
  // stünde das Projekt im nächsten Start-Composer noch gewählt. Nach dem Senden
  // ist der Thread nicht mehr leer, und die Thread-Anlage hat die Wahl schon
  // verbraucht (`GrueneratorThreadListAdapter`).
  const threadEmptyRef = useRef(true);
  threadEmptyRef.current = useAuiState((s) => s.optional.thread?.isEmpty ?? true);
  useEffect(() => {
    if (!projectId) return;
    useAgentStore.getState().setPendingGroup(projectId, teamShared, PROJECT_PICK_TTL_MS);
  }, [projectId, teamShared]);
  useEffect(() => {
    if (!projectId) return;
    return () => {
      const store = useAgentStore.getState();
      // Eine vorgemerkte Nachricht („Zusammenfassen" in der Projekt-Übersicht)
      // geht in diesem Projekt an /chat: die Wahl bleibt, die Thread-Anlage verbraucht sie.
      if (threadEmptyRef.current && store.pendingGroup?.id === projectId && !store.pendingMessage) {
        store.setPendingGroup(null);
      }
    };
  }, [projectId]);

  if (!threadAvailable) return null;

  return (
    <ThreadPrimitive.Root className={chatInnerClass({ projectId, wide })}>
      <NavigateToChatOnSend />
      {onTakeOver && threadSettled && (
        <ComposerShellHandover surface={surface} onReady={onTakeOver} />
      )}
      <GrueneratorComposer
        variant={variant}
        onNavigate={handleNavigate}
        firstName={firstName}
        requireProfileHydration
        toolbarExtra={isDesktopApp() ? <ComputerUseToggle /> : undefined}
        enablePastedTextAttachments
      />
      {/* Der KI-Hinweis des Composers ist hier ausgeblendet (s. o.): er steht im Chat. */}
      {!projectId && (
        <div className={COMPOSER_EXTRAS_ROW}>
          {IS_GRUENERATOR && <NewFeaturesMenu />}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1 empty:hidden">
            <ComposerProjectPicker onCreateProject={handleCreateProject} />
            {besideProjectPicker}
          </div>
        </div>
      )}
    </ThreadPrimitive.Root>
  );
};

export default ChatInnerReady;
