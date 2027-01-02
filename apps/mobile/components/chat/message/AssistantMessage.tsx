import { MessagePrimitive, useAuiState } from '@assistant-ui/react-native';
import {
  agentMentionables,
  chatPartGroupBy,
  getCustomAgentMentionables,
  getUserAgentMentionables,
  getDefaultAgent,
  selectReasoningText,
  selectRunActivity,
  selectSearchSources,
  selectSearchStatusLabel,
  selectStepAfterText,
  useFetchFullText,
  type ChatMessageMetadata,
  type Citation,
  type StatusPartLike,
} from '@gruenerator/chat';
import { usePublicUserAgents } from '@gruenerator/shared/grueneratoren';
import { useRouter } from 'expo-router';
import { Fragment, memo, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useMentionCatalog } from '../../../hooks/useMentionablesSync';
import { useTheme } from '../../../hooks/useTheme';
import { chatType, spacing } from '../../../theme';
import { routeWithParams } from '../../../types/routes';
import { ArtifactCard } from '../ArtifactCard';
import { BahnCard } from '../BahnCard';
import { ChatStatusLine } from '../ChatStatusLine';
import { CitationDetailSheet } from '../CitationDetailSheet';
import { CitationsFooter } from '../CitationsFooter';
import { ComputeCard } from '../ComputeCard';
import { ConfirmActionList } from '../ConfirmActionCard';
import { DocumentCreatedCard } from '../DocumentCreatedCard';
import { GeneratedImageDisplay } from '../GeneratedImageDisplay';
import { ImageGenerationFrame } from '../ImageGenerationFrame';
import { generationFrameFor } from '../imageGenerationView';
import { MemoryIndicator } from '../MemoryIndicator';
import { ResearchLogCard } from '../ResearchLogCard';
import { SearchImagesSection } from '../SearchImagesSection';
import { SharepicBloom } from '../SharepicBloom';
import { SharepicVariantCard } from '../SharepicVariantCard';
import { SocialPostCard } from '../SocialPostCard';

import { AgentBadge } from './AgentBadge';
import { AssistantActionBar } from './AssistantActionBar';
import { AssistantTextPart } from './AssistantTextPart';
import { BranchPicker } from './BranchPicker';
import { MessageCitationsContext } from './citationContext';
import { useMessageActions } from './messageActionsContext';
import { resolveMessageAgent, shouldShowAgentBadge } from './messageAgent';
import { MessageDaySeparator } from './MessageDaySeparator';
import { MessageErrorBanner } from './MessageErrorBanner';
import { messageLayout } from './messageLayout';
import { RunActivitySummary } from './RunActivitySummary';
import { ToolCallGroup } from './ToolCallGroup';
import { AssistantToolCallPartWithNarration } from './ToolCallPart';
import { VorlagenSuggestionsSection } from './VorlagenSuggestionsSection';

// Same grouping as web (`chatPartGroupBy`): adjacent tool calls collect into a
// run that `ToolCallGroup` frames; questions, approvals and result cards stand
// on their own.
//
// Reasoning renders NOTHING in document order: the thinking hangs under the
// status line's chevron (StatusLineDetails), and retires with it.
//
// `indicator="never"`: the typing dots belong to ChatStatusLine, which is the
// only place that knows whether something better is available. As a part slot
// they were a second, blind decider, happily filling every silence the shimmer's
// own gates produced — which is what a plain question looked like on mobile.
function AssistantMessageParts() {
  return (
    <MessagePrimitive.GroupedParts groupBy={chatPartGroupBy} indicator="never">
      {({ part, children }) => {
        switch (part.type) {
          case 'group-tool':
            return <ToolCallGroup indices={part.indices}>{children}</ToolCallGroup>;
          case 'group-text':
            return <>{children}</>;
          case 'text':
            return <AssistantTextPart text={part.text} />;
          case 'reasoning':
            return <></>;
          case 'tool-call':
            return <AssistantToolCallPartWithNarration {...part} />;
          default:
            return null;
        }
      }}
    </MessagePrimitive.GroupedParts>
  );
}

const readCustomAgents = () => [...getUserAgentMentionables(), ...getCustomAgentMentionables()];

export const AssistantMessage = memo(function AssistantMessage() {
  const theme = useTheme();
  const message = useAuiState((s) => s.message);
  const metadata = ((message.metadata as Record<string, unknown>)?.custom ??
    {}) as ChatMessageMetadata;
  const citations = metadata.citations;
  const generatedImage = metadata.generatedImage;
  const confirmActions = metadata.confirmActions;
  const createdDocument = metadata.createdDocument;
  const computeData = metadata.computeData;
  const socialPostData = metadata.socialPostData;
  const sharepicData = metadata.sharepicData;
  const bahnData = metadata.bahnData;
  const artifactData = metadata.artifactData;
  const searchImages = metadata.searchImages;
  const vorlagenSuggestions = metadata.vorlagenSuggestions;
  const interrupted = metadata.interrupted;

  // Which Grünerator wrote this. The user agents (own and shared, a colleague's
  // by row uuid) and the custom prompts come from the mention catalogues, which
  // may arrive after the messages. A colleague's public agent is in neither;
  // only then is the public list fetched (cached across messages).
  const customAgents = useMentionCatalog(readCustomAgents);
  const catalogued = resolveMessageAgent(metadata, agentMentionables, customAgents);
  const { data: publicAgents } = usePublicUserAgents(!catalogued && Boolean(metadata.agentId));
  const agent =
    catalogued ?? resolveMessageAgent(metadata, agentMentionables, customAgents, publicAgents);

  // While this (last) message is still streaming, surface the cycling stage word
  // + spinning cog the same way web does — the label rides on metadata.progress,
  // written by the shared SSE adapter. Retrieval steps draw no card; they ride
  // this line instead, naming the running search rather than the generic stage
  // word — and, like web, only until the answer text starts.
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const isLast = useAuiState((s) => s.message.isLast);
  const isStreaming = isRunning && isLast;
  const showActions = useMessageActions();
  const statusParts = message.content as ReadonlyArray<StatusPartLike>;
  const hasOwnDetail =
    message.content.some((p) => p.type === 'tool-call') ||
    message.content.some((p) => p.type === 'reasoning');
  // …except on an agentic turn, which keeps working after its first sentence.
  const stepAfterText = selectStepAfterText(statusParts);
  const toolStatus = selectSearchStatusLabel(statusParts);
  const reasoningText = selectReasoningText(statusParts);
  const statusSources = useMemo(() => selectSearchSources(statusParts), [statusParts]);
  // The trace the turn keeps after the line is gone — same rule as web. No
  // useMemo: the React Compiler memoizes it and rejects a manual one here.
  const runActivity = selectRunActivity(statusParts, metadata.turnDurationMs ?? null, isStreaming);
  const progress = metadata.progress;
  const generationFrame = generationFrameFor({
    isStreaming,
    generatedImage,
    sharepicData,
    progress,
  });

  const fetchFullText = useFetchFullText();
  const router = useRouter();
  const [selectedCitation, setSelectedCitation] = useState<Citation | null>(null);

  // One lookup the streamed text part reads to turn inline [N] markers into chips
  // that open the same detail sheet the "Quellen" footer uses.
  const citationCtx =
    !citations || citations.length === 0
      ? null
      : {
          citationMap: new Map<number, Citation>(citations.map((c) => [c.id, c])),
          onCitationPress: setSelectedCitation,
          // A readable document opens in the notebook reader; anything else in the
          // detail sheet, which offers the passage and the original URL.
          onSourceLinkPress: (citation: Citation) => {
            const { readerCollectionId, readerDocument, url, title } = citation;
            if (readerCollectionId && url) {
              router.push(
                routeWithParams('/(focused)/notebook-reader', {
                  collectionId: readerCollectionId,
                  sourceUrl: url,
                  query: '',
                  title,
                  fromChat: '1',
                })
              );
            } else if (readerDocument) {
              router.push(
                routeWithParams('/(focused)/notebook-reader', {
                  documentId: readerDocument.documentId,
                  ...(readerDocument.notebookId ? { notebookId: readerDocument.notebookId } : {}),
                  query: '',
                  title,
                  fromChat: '1',
                })
              );
            } else {
              setSelectedCitation(citation);
            }
          },
        };

  const messageText = message.content
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('');

  return (
    <Fragment>
      <MessageDaySeparator />
      <MessagePrimitive.Root style={[messageLayout.row, messageLayout.assistantRow]}>
        <View style={messageLayout.assistantContent}>
          {shouldShowAgentBadge(agent, getDefaultAgent()) && (
            <AgentBadge agent={agent} theme={theme} />
          )}
          <ChatStatusLine
            isStreaming={isStreaming}
            hasOwnDetail={hasOwnDetail}
            textLength={messageText.length}
            stepAfterText={stepAfterText}
            progress={progress}
            theme={theme}
            toolStatus={toolStatus}
            reasoningText={reasoningText}
            sources={statusSources}
          />
          {runActivity && <RunActivitySummary view={runActivity} theme={theme} />}
          {/* Deep-Research-Fortschritt: web zeigt ihn im ArtifactPanel, die App
            hat keins. Nur solange der Turn läuft — danach trägt die
            Bericht-Karte das Ergebnis. */}
          {isStreaming && <ResearchLogCard theme={theme} />}
          {/* Above the prose, like web: when a turn produced a post, the post is
            the answer and the surrounding text is commentary on it. */}
          {socialPostData && <SocialPostCard post={socialPostData} theme={theme} />}
          {/* Above the answer, like web: on a turn that found pictures they are the
            first thing the reader looks at, and a gallery that follows a
            thousand words is a gallery nobody scrolls to. Held back while the
            turn streams — the hit list is replaced wholesale by each search, so
            a mid-loop render would shuffle tiles under the reader's thumb. */}
          {!isStreaming && searchImages && searchImages.length > 0 && (
            <SearchImagesSection images={searchImages} theme={theme} />
          )}
          <MessageCitationsContext.Provider value={citationCtx}>
            <AssistantMessageParts />
          </MessageCitationsContext.Provider>
          {vorlagenSuggestions && (
            <VorlagenSuggestionsSection data={vorlagenSuggestions} theme={theme} />
          )}
          <MessageErrorBanner theme={theme} />
          {/* A turn whose row was still `streaming` when the thread reloaded. The
            partial text renders normally above — it is worth reading, it just
            must not look finished. */}
          {interrupted && (
            <Text style={[styles.interrupted, { color: theme.textSecondary }]}>
              Antwort wurde unterbrochen
            </Text>
          )}
          {/* Mirrors web's AssistantMessage: compute/chart cards appear once the
            stream is done — during streaming the progress affordance owns the
            space and the metadata may still be partial. */}
          {!isStreaming && computeData && <ComputeCard data={computeData} theme={theme} />}
          {!isStreaming && artifactData && <ArtifactCard artifact={artifactData} theme={theme} />}
          {!isStreaming && bahnData && <BahnCard data={bahnData} theme={theme} />}
          {/* Same precedence as web: the combined post draws its own sharepic
            column, and a generated image already IS the picture — the card
            would put a second one under it. */}
          {sharepicData && !generatedImage && !socialPostData && (
            <SharepicVariantCard data={sharepicData} theme={theme} bloomAnchor={message.id} />
          )}
          {/* Placeholder frame while the KI image is still being generated, in the
            slot the picture itself will occupy — web puts both above the answer,
            mobile has always shown generated images below it, and a placeholder
            somewhere else would make the image jump when it lands.

            A sharepic holds its card's 4:5 place while it is drafted, until the
            card arrives and shows the drawing itself; see `generationFrameFor`. */}
          {generationFrame === 'image' && <ImageGenerationFrame theme={theme} />}
          {generationFrame === 'sharepic' && (
            <SharepicBloom anchor={message.id} style={styles.sharepicBloom} />
          )}
          {generatedImage && <GeneratedImageDisplay image={generatedImage} theme={theme} />}
          {confirmActions && confirmActions.length > 0 && (
            <ConfirmActionList actions={confirmActions} theme={theme} />
          )}
          {createdDocument && <DocumentCreatedCard document={createdDocument} theme={theme} />}
          {citations && citations.length > 0 && (
            <CitationsFooter citations={citations} theme={theme} onSelect={setSelectedCitation} />
          )}
          {!isStreaming && progress?.memoryContext && (
            <MemoryIndicator memoryContext={progress.memoryContext} theme={theme} />
          )}
        </View>
        <BranchPicker theme={theme} />
        {/* Like ChatGPT, the actions arrive with the finished answer. Mounted while
          streaming, the bar and its sheets re-rendered on every token. */}
        {!isStreaming && showActions && (
          <AssistantActionBar theme={theme} messageText={messageText} metadata={metadata} />
        )}
        <CitationDetailSheet
          citation={selectedCitation}
          theme={theme}
          onClose={() => setSelectedCitation(null)}
          fetchFullText={fetchFullText}
        />
      </MessagePrimitive.Root>
    </Fragment>
  );
});

const styles = StyleSheet.create({
  // Web: the drafting bloom is 4:5, at most 300 px wide, rounded-2xl.
  sharepicBloom: {
    width: '100%',
    maxWidth: 300,
    aspectRatio: 4 / 5,
    borderRadius: 16,
    marginBottom: 12,
  },
  interrupted: {
    ...chatType.chatMeta,
    marginTop: spacing.xxsmall,
    fontStyle: 'italic',
  },
});
