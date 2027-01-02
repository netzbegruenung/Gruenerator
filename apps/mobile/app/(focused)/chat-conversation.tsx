import { useAui, useAuiState } from '@assistant-ui/react-native';
import {
  findRegistryAgent,
  getUserAgentMentionables,
  useAgentStore,
  useFriendOpened,
} from '@gruenerator/chat';
import {
  getSystemAgent,
  isAgentVisibleForPlatform,
  localizeAgent,
  resolveAgentSlug,
  type Agent,
} from '@gruenerator/shared/agents';
import { usePublicUserAgents, useUserAgents } from '@gruenerator/shared/grueneratoren';
import { useAuth, useFriends } from '@gruenerator/shared/hooks';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { AssistantThread, type ThreadWelcome } from '../../components/chat';
import { ChatBackdrop } from '../../components/chat/ChatBackdrop';
import { InitialTurnSender } from '../../components/chat/InitialTurnSender';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { VOICE_DOCK_INSET, VoiceCallBar, VoiceCallOverlay } from '../../components/voice/VoiceCall';
import { WaveformIcon } from '../../components/voice/WaveformIcon';
import { useChatAgentSelection } from '../../hooks/useChatAgentSelection';
import { useLinkedThreadId } from '../../hooks/useLinkedThreadId';
import { useMentionCatalog } from '../../hooks/useMentionablesSync';
import { useScreenActive } from '../../hooks/useScreenActive';
import { useThreadProject } from '../../hooks/useThreadProject';
import { MobileChatProvider } from '../../providers/MobileChatProvider';
import { runProjectChatHandoff } from '../../services/projectChatThread';
import { lightTheme, darkTheme } from '../../theme';
import { routeWithParams } from '../../types/routes';
import { goBackOr } from '../../utils/navigation';

import type { Theme } from '../../theme/colors';

// Pre-fills the composer without sending (e.g. a `/skill ` or `@tool ` mention
// dropped in from the drawer), so the user can keep typing before submitting.
function ComposerPrefiller({ text }: { text: string }) {
  const aui = useAui();

  const prefill = useEffectEvent(() => {
    if (text) aui.composer.setText(text);
  });

  useEffect(() => {
    prefill();
  }, []);

  return null;
}

/**
 * The chat with its voice call: the call button sits beside Send whenever the
 * runtime offers a call, and a running call lays its blob over this very chat
 * and takes the composer's place — there is no second screen to come back from.
 */
function ConversationThread({
  theme,
  welcome,
  startInCall,
  startsInProject,
}: {
  theme: Theme;
  welcome: ThreadWelcome | undefined;
  startInCall: boolean;
  /** Opened from a Projekt page; the thread may not exist yet. */
  startsInProject: boolean;
}) {
  const [inCall, setInCall] = useState(startInCall);
  const threadId = useAgentStore((s) => s.currentThreadId);
  const offersVoice = useAuiState((s) => s.thread.capabilities.voice);
  // Not in a Projekt: the server gives a call the thread so far, but none of the
  // Projekt's instructions, files or recipes. A call from a new chat creates its
  // thread while it runs, so looking that one up must not end the call.
  const { data: projectId } = useThreadProject(threadId, offersVoice && !startsInProject);
  const isOutside = threadId === null || projectId === null || inCall;
  const canCall = offersVoice && !startsInProject && isOutside;
  const startCall = useCallback(() => setInCall(true), []);
  const endCall = useCallback(() => setInCall(false), []);
  const callAccessory = useMemo(
    () => ({
      icon: WaveformIcon,
      onPress: startCall,
      accessibilityLabel: 'Sprachgespräch starten',
    }),
    [startCall]
  );
  const calling = canCall && inCall;

  return (
    <AssistantThread
      theme={theme}
      welcome={welcome}
      transparent
      {...(canCall && { composerAccessory: callAccessory, composerAccessoryBesideAction: true })}
      listOverlay={calling ? <VoiceCallOverlay /> : null}
      dock={calling ? <VoiceCallBar onEnd={endCall} /> : null}
      listBottomInset={calling ? VOICE_DOCK_INSET : 0}
      followLatest={calling}
    />
  );
}

/** A friend chat on screen counts as opened: app in front and this screen focused. */
function useMarkFriendOpened(threadId: string | null) {
  const active = useScreenActive();
  const friend = useFriends().data?.find((f) => f.threadId !== null && f.threadId === threadId);
  useFriendOpened(friend?.id ?? null, active);
}

type ChatConversationParams = {
  threadId: string;
  /** `friends`: opened on the Friends page, a back arrow leads there. */
  from?: string;
  initialMessage?: string;
  /** @deprecated Notebook questions open the notebook chat; kept so older
   *  links still land there instead of in an agent chat. */
  notebookId?: string;
  agentId?: string;
  initialComposerText?: string;
  /** `1` opens the chat in a voice call (the start page's call button). */
  voice?: string;
  /** New chat filed in this Projekt (the Projekt page's composer). */
  groupId?: string;
  /** `1`: a team chat — every member of the Projekt may write in it. */
  teamShared?: string;
  /** Unique per start from the Projekt page: a remount must not start it twice. */
  handoff?: string;
};

export default function ChatConversationScreen() {
  const params = useLocalSearchParams<ChatConversationParams>();
  if (params.notebookId && !params.agentId) {
    return (
      <Redirect
        href={routeWithParams('/notebook/[id]/chat', {
          id: params.notebookId,
          ...(params.threadId && params.threadId !== 'new' && { threadId: params.threadId }),
          ...(params.initialMessage && { initialMessage: params.initialMessage }),
        })}
        withAnchor
      />
    );
  }
  return <ChatConversation {...params} />;
}

function ChatConversation({
  threadId,
  initialMessage,
  agentId,
  initialComposerText,
  voice,
  groupId,
  teamShared,
  handoff,
  from,
}: ChatConversationParams) {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const { locale } = useAuth();

  // Web-only agents (e.g. the canvas-editor-backed sharepic agent) have no mobile
  // renderer — a shared deep link must not select one. Fall back to the universal
  // assistant so the chat still works.
  //
  // Derived from the route param rather than the agent store, and shared by the
  // header and the effect below: the store is written *in* that effect, so
  // reading it here would name the previous agent for one frame. And the header
  // must name the agent the chat actually runs, not the one the link asked for.
  const resolvedAgentId = useMemo(() => {
    if (!agentId) return null;
    // The Marktplatz and web links name an agent by its URL slug (`presse`);
    // the registry, the header and the request need its identifier.
    const canonical = resolveAgentSlug(agentId);
    const linked = getSystemAgent(canonical);
    return linked && !isAgentVisibleForPlatform(linked, 'mobile')
      ? 'gruenerator-universal'
      : canonical;
  }, [agentId]);

  // Only user agents need these lists; a system agent resolves from the bundled
  // registry with no request at all.
  const isSystemAgent = Boolean(resolvedAgentId && getSystemAgent(resolvedAgentId));
  const needsUserAgents = Boolean(resolvedAgentId) && !isSystemAgent;
  const { data: userAgents = [] } = useUserAgents(needsUserAgents);
  const { data: publicAgents = [] } = usePublicUserAgents(needsUserAgents);

  const sharedAgents = useMentionCatalog(getUserAgentMentionables);

  /**
   * Who the user is talking to, for the header and the empty state.
   *
   * Without this the screen said "Chat" and showed the generic greeting no
   * matter which Grünerator was selected — the choice was invisible the moment
   * it was made, and the agent's own opening question went unused.
   */
  const activeAgent = useMemo((): Pick<
    Agent,
    'title' | 'description' | 'welcomeQuestion' | 'openingQuestions'
  > | null => {
    if (!resolvedAgentId) return null;
    const system = getSystemAgent(resolvedAgentId);
    if (system) return localizeAgent(system, locale ?? 'de-DE');
    // User agents carry no locale variants — they are written by their owner.
    // Own first: an identifier names the caller's own agent, a colleague's
    // public one arrives as its row uuid.
    const userAgent = findRegistryAgent([...userAgents, ...publicAgents], resolvedAgentId);
    if (userAgent) return userAgent;
    // A colleague's agent shared into a project (opened by uuid from the project
    // feed) is only in the mention catalogue `useMentionablesSync` fills: it
    // names itself, but carries no opening questions.
    const shared = sharedAgents.find((m) => m.identifier === resolvedAgentId);
    return shared
      ? { title: shared.title, description: shared.description, openingQuestions: [] }
      : null;
  }, [resolvedAgentId, locale, userAgents, publicAgents, sharedAgents]);

  const welcome: ThreadWelcome | undefined = activeAgent
    ? {
        title: activeAgent.welcomeQuestion ?? activeAgent.title,
        subtitle: activeAgent.description,
        suggestions: activeAgent.openingQuestions ?? [],
      }
    : undefined;

  useChatAgentSelection(resolvedAgentId, locale);

  const isNewChat = threadId === 'new';
  // Links carry a slug (Tagesbriefing, Meldungen); the history needs the row id.
  const linkedThreadId = useLinkedThreadId(isNewChat ? null : threadId);
  useMarkFriendOpened(linkedThreadId ?? null);

  return (
    // The same chrome as every tab — drawer button, centred title — instead of a
    // header of the chat's own. Opened from the Friends page it leads back there.
    <ScreenScaffold
      title={activeAgent?.title ?? 'Chat'}
      backdrop={<ChatBackdrop />}
      {...(from === 'friends' && { onBack: () => goBackOr('/(focused)/friends') })}
    >
      {linkedThreadId !== undefined && (
        <MobileChatProvider threadId={linkedThreadId}>
          <ConversationThread
            theme={theme}
            welcome={welcome}
            startInCall={voice === '1'}
            startsInProject={!!groupId}
          />
          {isNewChat && (
            <InitialTurnSender
              message={initialMessage ?? ''}
              {...(groupId && {
                beforeSend: () =>
                  runProjectChatHandoff(`${groupId}:${handoff ?? ''}`, {
                    groupId,
                    teamShared: teamShared === '1',
                  }),
              })}
            />
          )}
          {isNewChat && initialComposerText && <ComposerPrefiller text={initialComposerText} />}
        </MobileChatProvider>
      )}
    </ScreenScaffold>
  );
}
