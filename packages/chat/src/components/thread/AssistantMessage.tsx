'use client';

import { MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { FRIEND_PROACTIVE_INTENT } from '@gruenerator/contracts';
import { friendForAgent, getSystemAgent, type SkillIcon } from '@gruenerator/shared/agents';
import { memo, useCallback, useMemo, useState } from 'react';

import { CitationProvider, useFetchFullText } from '../../context/CitationContext';
import { resolveAgentIcon } from '../../lib/agentIcons';
import { getDefaultAgent } from '../../lib/agents';
import { resolveCitations } from '../../lib/citationUtils';
import { SOURCE_TIER_LABEL } from '../../lib/notebookSourceTier';
import { phosphorAgentIcon } from '../../lib/phosphorAgentIcon';
import { selectRunActivity } from '../../lib/runActivityView';
import { lastSharepicToolCallId, selectSharepicPreamble } from '../../lib/sharepicPlacement';
import { fallbackSkillIcon } from '../../lib/skillIcons';
import { chatPartGroupBy } from '../../lib/toolRunGrouping';
import {
  selectReasoningText,
  selectSearchSources,
  selectSearchStatusLabel,
  selectStepAfterText,
  type StatusPartLike,
} from '../../lib/toolStatusLine';
import { cn } from '../../lib/utils';
import { findRegistryAgent, useUserAgentsRegistry } from '../../stores/userAgentsRegistry';
import { FriendLoadingIcon, GrueneratorHomeIconLoading } from '../icons';
import { ArtifactCard } from '../message-parts/ArtifactCard';
import { BahnCard } from '../message-parts/BahnCard';
import { CitationMarkdownText } from '../message-parts/CitationMarkdownText';
import { ComputeCard } from '../message-parts/ComputeCard';
import { FollowUpSuggestions } from '../message-parts/FollowUpSuggestions';
import { GeneratedImageDisplay } from '../message-parts/GeneratedImageDisplay';
import { ImageGenerationFrame } from '../message-parts/ImageGenerationFrame';
import { MessageActions } from '../message-parts/MessageActions';
import { MessageErrorBanner } from '../message-parts/MessageErrorBanner';
import { MessageDaySeparator } from '../message-parts/MessageTimestamp';
import { RecipeChips } from '../message-parts/RecipeChips';
import { RunActivitySummary } from '../message-parts/RunActivitySummary';
import { SearchImagesSection } from '../message-parts/SearchImagesSection';
import { SearchResultsSection, type AdditionalSource } from '../message-parts/SearchResultsSection';
import { SharepicBloom } from '../message-parts/SharepicBloom';
import { SharepicVariantStack } from '../message-parts/SharepicVariantStack';
import { SkillBadge } from '../message-parts/SkillBadge';
import { SocialPostCard } from '../message-parts/SocialPostCard';
import { StreamingStatusLine } from '../message-parts/StreamingStatusLine';
import { ToolCallGroup } from '../message-parts/ToolCallGroup';
import { VorlagenSuggestionsSection } from '../message-parts/VorlagenSuggestionsSection';
import { ConfirmActionList } from '../tool-ui/ConfirmActionCard';
import { DocumentCreatedCard } from '../tool-ui/DocumentCreatedCard';
import { ElicitationCard } from '../tool-ui/ElicitationCard';
import { GrueneratorToolFallback } from '../tool-ui/GrueneratorToolUIs';

import { useChatDensity, useChatMessageActions } from './chatDensityContext';
import { MemoryUpdatedNotice } from './MemoryUpdatedNotice';

import type { ChatMessageMetadata } from '../../types/messageMetadata';

function AssistantMessageTextPart() {
  const isCompact = useChatDensity() === 'compact';
  return (
    <div
      className={
        isCompact
          ? 'prose prose-sm max-w-none min-w-0 break-words text-[13px] [&_h1]:text-base [&_h1]:mt-3 [&_h1]:mb-2 [&_h2]:text-[15px] [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h3]:text-sm [&_h3]:mt-2 [&_h3]:mb-1 [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-0.5'
          : 'prose prose-sm max-w-none min-w-0 break-words'
      }
    >
      <CitationMarkdownText />
    </div>
  );
}

/**
 * `foldBefore`: text runs that end before this part index are the sharepic
 * preamble of a finished turn — they now live in the „Gearbeitet für …" row.
 */
function AssistantMessageParts({ foldBefore }: { foldBefore: number | null }) {
  return (
    // `indicator="never"`: the old `Parts` rendered an empty text part at the
    // end of a running turn without text. It drew nothing; the running turn is
    // announced by the status line.
    <MessagePrimitive.GroupedParts groupBy={chatPartGroupBy} indicator="never">
      {({ part, children }) => {
        switch (part.type) {
          case 'group-tool':
            return <ToolCallGroup indices={part.indices}>{children}</ToolCallGroup>;
          case 'group-text':
            return foldBefore != null && part.indices.every((i) => i < foldBefore) ? (
              <></>
            ) : (
              <>{children}</>
            );
          case 'text':
            return <AssistantMessageTextPart />;
          case 'reasoning':
            // Reasoning renders NOTHING in document order: the thinking hangs
            // under the status line's chevron instead (StatusLineDetails), and
            // retires with it.
            return <></>;
          case 'tool-call':
            // Konnektor-Werkzeuge tragen erst zur Laufzeit gebildete Namen und
            // stehen deshalb in keiner Toolkit-Registry. Ohne Fallback rendern
            // sie nichts — auch keine Freigabe-Karte.
            return part.toolUI ?? <GrueneratorToolFallback {...part} />;
          default:
            // `null` keeps registered data renderers (assistant-ui's default).
            return null;
        }
      }}
    </MessagePrimitive.GroupedParts>
  );
}

export const AssistantMessage = memo(function AssistantMessage() {
  const message = useAuiState((s) => s.message);
  const density = useChatDensity();
  const isCompact = density === 'compact';
  const custom = message.metadata?.custom as ChatMessageMetadata | undefined;
  const userAgents = useUserAgentsRegistry((s) => s.userAgents);

  // Resolve the agent that PRODUCED this message from its own metadata only.
  // The chat adapter sets `custom.agentId` on every frame when an
  // agent is active, so this covers normal agent chats. Surfaces with no agent
  // (notebook QA, eigener chat) leave it unset → no agent avatar/badge. We do
  // NOT fall back to the currently-selected agent: selection is ambient UI state,
  // not message provenance, and leaks the wrong agent into notebook answers.
  // In lokale Variablen gezogen, damit die useMemo-Deps exakt den gelesenen
  // Werten entsprechen — optional-gechainte Deps (`custom?.agentId`) kann der
  // React Compiler nicht erhalten und überspringt sonst die ganze Komponente.
  const agentId = custom?.agentId ?? null;
  // The agent only, never a recipe: what shaped the text is in `recipesUsed`.
  // `agentMention` is what the person typed, which the server may have dropped.
  const messageAgent = useMemo<
    | {
        identifier: string;
        icon: SkillIcon;
        backgroundColor: string;
        avatar: string;
        title: string;
      }
    | undefined
  >(() => {
    if (!agentId) return undefined;
    const system = getSystemAgent(agentId);
    if (system) {
      // Friends and editor assistants have a surface of their own.
      if (system.hiddenFromInventory) return undefined;
      return {
        identifier: system.identifier,
        icon: resolveAgentIcon(system.identifier, system.iconKey) ?? fallbackSkillIcon,
        backgroundColor: system.backgroundColor,
        avatar: system.avatar,
        title: system.title,
      };
    }
    // User agents resolve from the registry (a colleague's agent by row uuid);
    // their Phosphor `iconKey` goes through the dynamic resolver.
    const ua = findRegistryAgent(userAgents, agentId);
    return ua
      ? {
          identifier: ua.identifier,
          icon: phosphorAgentIcon(ua.iconKey ?? 'PiSparkle'),
          backgroundColor: ua.backgroundColor,
          avatar: ua.avatar,
          title: ua.title,
        }
      : undefined;
  }, [agentId, userAgents]);

  // Welche Rezepte galten, sagt allein der Server: live über `recipes_applied`,
  // am Ende über `done.metadata.recipesUsed`, nach dem Reload aus der Zeile.
  const recipesUsed = custom?.streamMetadata?.recipesUsed ?? custom?.recipesUsed ?? null;
  const hasRecipes = recipesUsed != null && recipesUsed.length > 0;
  // „Leichte Sprache" heißt als Agent wie als Rezept so — dann reicht der Chip.
  const agentBadge =
    messageAgent != null &&
    messageAgent.identifier !== getDefaultAgent() &&
    !recipesUsed?.some((r) => r.title === messageAgent.title)
      ? messageAgent
      : null;
  const fetchFullText = useFetchFullText();

  const textContent = message.content
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('');

  const isStreaming = message.status?.type === 'running';

  // Everything the status line needs, read off the same parts it lives on.
  // Retrieval steps and reasoning draw no block of their own: the running search
  // IS the label, the thinking and the hits hang under its chevron, and
  // `hasOwnDetail` retires the lot the moment the answer text starts.
  const statusParts = message.content as ReadonlyArray<StatusPartLike>;
  const hasOwnDetail =
    message.content.some((p) => p.type === 'tool-call') ||
    message.content.some((p) => p.type === 'reasoning');
  // …except on an agentic turn, which keeps working after its first sentence.
  const stepAfterText = selectStepAfterText(statusParts);
  const toolStatus = selectSearchStatusLabel(statusParts);
  const reasoningText = selectReasoningText(statusParts);
  const statusSources = useMemo(() => selectSearchSources(statusParts), [statusParts]);
  // The trace the turn keeps after the line is gone — only for turns that worked.
  const turnDurationMs = custom?.turnDurationMs ?? null;
  // A loop sharepic draws at its tool call (SharepicToolRender), in document
  // order; only sharepics without one (social post, single pass) keep the slot
  // above the parts. Its opening sentence folds into the row once it is done.
  const hasSharepicCall = lastSharepicToolCallId(statusParts) != null;
  const sharepicPreamble = useMemo(
    () => selectSharepicPreamble(statusParts, isStreaming),
    [statusParts, isStreaming]
  );
  const preambleText = sharepicPreamble?.text ?? null;
  const runActivity = useMemo(
    () => selectRunActivity(statusParts, turnDurationMs, isStreaming, preambleText),
    [statusParts, turnDurationMs, isStreaming, preambleText]
  );

  const citations = useMemo(
    () => resolveCitations(custom as Record<string, unknown> | undefined),
    [custom]
  );
  const additionalSources = custom?.additionalSources as AdditionalSource[] | undefined;
  const searchImages = custom?.searchImages;

  // `citations` resolved, not `custom.citations`: the Word export renders its
  // "Verwendete Quellen" appendix from this list, and a notebook answer restored
  // from an older stored message carries its sources only as `rawCitations`.
  const actionsMetadata = useMemo(() => {
    if (!custom) return undefined;
    return {
      citations,
      searchResults: custom.searchResults,
      intent: custom.streamMetadata?.intent,
      searchCount: custom.streamMetadata?.searchCount,
      generatedImage: custom.generatedImage,
    };
  }, [custom, citations]);

  const showSearchResults = !isStreaming && citations.length > 0;

  /**
   * Images render on their own, NOT inside the sources disclosure.
   *
   * They used to live in there, and that made them unreachable in the very case
   * they exist for: an image search registers no text sources, so `citations` is
   * empty — and with empty citations the action row's "Quellen" trigger renders
   * nothing at all, while the section itself was in controlled mode and had no
   * trigger of its own. The images were in the DOM and behind no button.
   *
   * Putting them under the answer is also the honest place for them: a source
   * backs a claim and belongs behind a disclosure, but these ARE the answer —
   * they only ever arrive when the user asked to see pictures.
   */
  const showSearchImages = !isStreaming && (searchImages?.length ?? 0) > 0;

  // Owned here, not in SearchResultsSection: the trigger sits in the action row
  // and the list below it, so neither of the two can hold the state alone.
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const toggleSources = useCallback(() => setSourcesOpen((v) => !v), []);

  // A text-less turn (image only) renders no action row, so the trigger has
  // nowhere to live — the list falls back to carrying its own.
  const showActions = useChatMessageActions() && !isStreaming && textContent.length > 0;
  // Persisted `intent` also carries values outside the classifier enum, such as
  // a Friend's own message; read it as a plain string.
  const persistedIntent: string | undefined = custom?.streamMetadata?.intent;

  // A friend's chat waits with the friend's animal instead of the cog.
  const friend = friendForAgent(agentId);
  const loadingIconProps = {
    loading: isStreaming,
    width: isCompact ? 24 : 32,
    height: isCompact ? 24 : 32,
    className: 'flex-shrink-0',
    style: { opacity: isStreaming ? 1 : 0, transition: 'opacity 0.3s ease' },
    'aria-hidden': !isStreaming,
  };

  return (
    <>
      <MessageDaySeparator />
      <MessagePrimitive.Root
        // No `gap` on the row: the icon column carries its own right margin so it
        // can collapse to nothing together with its width (a flex gap survives a
        // zero-width item and would leave the indent half in place).
        className={
          isCompact
            ? 'group mx-auto flex w-full min-w-0 items-start [content-visibility:auto] [contain-intrinsic-size:auto_200px]'
            : 'group mx-auto flex w-full min-w-0 max-w-3xl items-start [content-visibility:auto] [contain-intrinsic-size:auto_200px]'
        }
      >
        {messageAgent ? (
          <div
            className={
              isCompact
                ? 'mr-2 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-white'
                : 'mr-4 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-white'
            }
            style={{ backgroundColor: messageAgent.backgroundColor }}
          >
            <messageAgent.icon className={isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden />
          </div>
        ) : (
          // Stays mounted (rather than swapping to a placeholder) so the
          // built-in bar/dot fade in GrueneratorHomeIconLoading keeps running,
          // and fades its own opacity out once streaming ends — an unmount
          // would cut that transition short.
          //
          // On a phone the faded-out icon must also give up its FOOTPRINT: a
          // 32px column plus a 16px gap left every finished answer indented by
          // 48px against 16px of right padding, which reads as a broken margin.
          // The column collapses in step with the opacity fade; from `sm` up it
          // stays put, where it lines the answer up with agent-avatar turns.
          <div
            className={cn(
              'flex-shrink-0 overflow-hidden transition-[width,margin] duration-300 ease-out',
              isCompact ? 'mr-2 w-6' : isStreaming ? 'mr-4 w-8' : 'mr-0 w-0 sm:mr-4 sm:w-8'
            )}
          >
            {friend ? (
              <FriendLoadingIcon friendId={friend.id} {...loadingIconProps} />
            ) : (
              <GrueneratorHomeIconLoading {...loadingIconProps} />
            )}
          </div>
        )}
        {/* `relative`: `sr-only` ist `position: absolute`. Ohne positionierten
            Elternteil INNERHALB des Scrollbereichs ist der Enthaltenden-Block der
            Thread-Root oberhalb des Viewports — die Viewport-Kappung greift dann
            nicht, und die statische Position der Marke (weit unten im Verlauf)
            verlängert das Dokument um tausende Pixel. */}
        <div className="relative min-w-0 flex-1">
          {/* Offenlegung der KI-Interaktion (Art. 50 Abs. 1 KI-VO). Sichtbar
            trägt das Icon die Zuordnung, es ist aber aria-hidden — ohne diese
            Zeile sagt der Screenreader nicht, wer hier spricht. */}
          <span className="sr-only">KI-generierte Antwort:</span>
          {(agentBadge || hasRecipes) && (
            <div className="flex flex-wrap items-center gap-x-1.5">
              {agentBadge && (
                <SkillBadge
                  avatar={agentBadge.avatar}
                  icon={agentBadge.icon}
                  title={agentBadge.title}
                  backgroundColor={agentBadge.backgroundColor}
                />
              )}
              {hasRecipes && <RecipeChips recipes={recipesUsed} />}
            </div>
          )}
          {custom?.sourceTier === 'documents-first' && (
            <div className="mb-1.5 inline-flex items-center rounded-full bg-primary/5 px-2.5 py-1 text-xs text-foreground-muted">
              {SOURCE_TIER_LABEL}
            </div>
          )}

          <StreamingStatusLine
            isStreaming={isStreaming}
            hasOwnDetail={hasOwnDetail}
            stepAfterText={stepAfterText}
            textContent={textContent}
            custom={custom}
            toolStatus={toolStatus}
            reasoningText={reasoningText}
            sources={statusSources}
          />
          {runActivity && <RunActivitySummary view={runActivity} />}

          {custom?.socialPostData && (
            <SocialPostCard
              post={custom.socialPostData}
              {...(custom.sharepicData ? { sharepicData: custom.sharepicData } : {})}
            />
          )}
          {custom?.sharepicData &&
            !hasSharepicCall &&
            !custom?.generatedImage &&
            !custom?.socialPostData && (
              <SharepicVariantStack data={custom.sharepicData} bloomAnchor={message.id} />
            )}
          {custom?.generatedImage && <GeneratedImageDisplay image={custom.generatedImage} />}

          {/* Platzhalter-Rahmen, solange das KI-Bild noch generiert wird — für
              die Bild-Intents (Generierung + Bearbeitung). Sharepics blühen
              unter den Parts; Social Posts rendern ihre eigene Karte. Beide
              teilen bloß dieselbe progress-Stage. */}
          {isStreaming &&
            !custom?.generatedImage &&
            custom?.progress?.stage === 'generating_image' &&
            (custom.progress.intent === 'image' || custom.progress.intent === 'image_edit') && (
              <ImageGenerationFrame />
            )}

          {/* Above the answer, not under it: on a turn that found pictures they are
            the first thing the reader looks at, and a gallery that follows a
            1000-word text is a gallery nobody scrolls to. */}
          {showSearchImages && searchImages && <SearchImagesSection images={searchImages} />}

          <CitationProvider citations={citations} fetchFullText={fetchFullText}>
            <AssistantMessageParts foldBefore={sharepicPreamble?.beforeIndex ?? null} />
          </CitationProvider>

          {/* Under the parts, where the `sharepic` call will stand: the turn's
              sentence appears above the drawing, and the call takes it over in
              place (SharepicToolRender, same clock). */}
          {isStreaming &&
            custom?.progress?.sharepicPending &&
            !custom.sharepicData &&
            !hasSharepicCall && (
              <SharepicBloom
                anchor={message.id}
                className="mb-3 aspect-[4/5] w-[min(100%,300px)] rounded-2xl"
              />
            )}

          {custom?.vorlagenSuggestions && (
            <VorlagenSuggestionsSection data={custom.vorlagenSuggestions} />
          )}

          <MessageErrorBanner />

          {custom?.interrupted && (
            <p className="text-xs text-foreground-muted italic">Antwort wurde unterbrochen</p>
          )}

          {!isStreaming && custom?.evidenceWeak && (
            <p className="text-xs text-foreground-muted italic">{custom.evidenceWeak}</p>
          )}

          {!isStreaming && custom?.artifactData && <ArtifactCard artifact={custom.artifactData} />}
          {!isStreaming && custom?.computeData && <ComputeCard data={custom.computeData} />}
          {!isStreaming && custom?.bahnData && <BahnCard data={custom.bahnData} />}

          {/* While streaming: the server's call waits for this answer. */}
          {custom?.elicitations?.map((elicitation) => (
            <ElicitationCard
              key={elicitation.elicitationId}
              elicitation={elicitation}
              isRunning={isStreaming}
            />
          ))}

          {!isStreaming && custom?.confirmActions && custom.confirmActions.length > 0 && (
            <ConfirmActionList actions={custom.confirmActions} />
          )}

          {!isStreaming && custom?.createdDocument && (
            <DocumentCreatedCard document={custom.createdDocument} />
          )}

          {showActions && (
            <MessageActions
              content={textContent}
              metadata={actionsMetadata}
              showFeedback={
                custom?.streamMetadata?.traceId != null ||
                persistedIntent === FRIEND_PROACTIVE_INTENT
              }
              {...(showSearchResults
                ? { sources: citations, sourcesOpen, onToggleSources: toggleSources }
                : {})}
            />
          )}

          {!isStreaming && <FollowUpSuggestions />}

          {showSearchResults && (
            <SearchResultsSection
              citations={citations}
              additionalSources={additionalSources}
              {...(showActions ? { open: sourcesOpen, onOpenChange: setSourcesOpen } : {})}
            />
          )}

          {!isStreaming && (
            <MemoryUpdatedNotice
              persisted={custom?.memoryUpdated === true}
              messageId={custom?.persistedMessageId ?? null}
            />
          )}
        </div>
      </MessagePrimitive.Root>
    </>
  );
});
