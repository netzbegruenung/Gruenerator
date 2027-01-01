/**
 * What a turn looks like to the classifier tiers.
 *
 * `buildTurnFacts` runs once per turn. Plain fields are cheap and pure. What
 * asks a model or runs the rule table is a function: it computes on first use
 * and at most once, so a turn that a cheap tier claims never pays for it.
 */

import { isSharepicEditInstruction } from '../../../../../routes/chat/services/sharepicEditHeuristics.js';
import { documentChatIdsToSearch } from '../../../../../routes/chat/services/wholeDocument.js';
import { analyzeTemporality } from '../../../../../services/search/TemporalAnalyzer.js';
import { getActiveAnchors } from '../anchorContext.js';
import {
  DOC_MODIFY_PATTERN,
  extractMessageText,
  formatConversationHistory,
  hasImageEditVerb,
  heuristicClassify,
  type HeuristicResult,
  isImageRegenRequest,
  looksMultiTopic,
  NOUN_TRIGGER_MAX_LENGTH,
} from '../classifierHeuristics.js';
import {
  acceptsVorlagenOffer,
  detectComplexity,
  NON_SEARCH_INTENTS,
} from '../classifierSignals.js';
import { resolveEditTarget } from '../editTargetResolver.js';
import { isNegatedArtifactRequest } from '../fastPathGuards.js';
import {
  GENERATION_SIGNAL,
  type GenerationVerdict,
  resolveGenerationScope,
} from '../generationResolver.js';

import type { ChatGraphState, ThreadToolContext } from '../../types.js';

/** What a tier that claims the turn writes into the graph state. */
export type TierDecision = Partial<ChatGraphState>;

/**
 * What the edit-target resolver picked this turn. A holder instead of a return
 * field: the pick happens in Tier 2.7, but the turn often returns from a later
 * tier (an open document skips the doc branch there), and the early sharepic
 * branches need the pick either way (#6215).
 */
export interface EditTargetPick {
  picked: ThreadToolContext | null;
}

interface HeuristicVerdict {
  heuristic: HeuristicResult;
  needsDecomposition: boolean;
  /** The raw `&&` value, not a boolean: it goes into the decision journal as is. */
  isVagueFollowup: boolean | '' | null;
  /** The table's confidence minus what the shape of the turn takes off it. */
  effectiveConfidence: number;
}

export interface TurnFacts {
  state: ChatGraphState;
  startTime: number;
  messages: ChatGraphState['messages'];
  /** The typed message, for string content and for AI SDK parts. */
  userContent: string;
  /** The same without the "@Label" texts of its mentions, where the turn has that. */
  askText: string;
  /** Prior conversation as context for the small resolvers. */
  conversationContext: string | null;
  /**
   * Topical hints from state anchors (open doc, doc-mentions, board,
   * attachments, images) so the query optimizer can resolve anaphoric
   * references like "dazu", "dies", "darüber" to a concrete subject.
   */
  topicalContext: string | null;
  temporal: ReturnType<typeof analyzeTemporality>;
  complexity: ReturnType<typeof detectComplexity>;

  hasNotebooks: boolean;
  hasDocuments: boolean;
  documentChatToSearch: string[];
  hasDocumentChat: boolean;
  hasWolkeFiles: boolean;
  hasConnectFiles: boolean;
  hasNotebookSources: boolean;
  hasBoards: boolean;
  hasCurrentBoard: boolean;
  hasCurrentDocument: boolean;
  hasDocMentions: boolean;
  hasAttachmentContext: boolean;
  hasImageAttachments: boolean;
  hasAnyDocuments: boolean;
  hasSheetMentions: boolean;
  /** Too long for a noun in it to count as an order: probably pasted material. */
  isLongPaste: boolean;

  /**
   * The thread artifact this turn is about: the NEWEST one, unless the thread
   * holds several and the resolver picked an older one — see pickThreadArtifact.
   */
  threadArtifact: () => Promise<ThreadToolContext | null>;
  /** The rule table's verdict (Tier 3 and everything below it). */
  heuristicVerdict: () => HeuristicVerdict;
  /**
   * The generation resolver's answer (Tier 3.8). `null`: asked, no verdict
   * (timeout, failure, garbage). `'not_asked'`: the message carries no
   * generation signal, or it forbids the artifact.
   */
  generationScope: () => Promise<GenerationVerdict | 'not_asked' | null>;
}

function once<T>(compute: () => T): () => T {
  let memo: { value: T } | null = null;
  return () => (memo ??= { value: compute() }).value;
}

export function buildTurnFacts(
  state: ChatGraphState,
  startTime: number,
  editTarget: EditTargetPick
): TurnFacts {
  const { messages } = state;
  const lastUserMessage = messages.filter((m) => m.role === 'user').pop();
  const userContent = extractMessageText(lastUserMessage?.content);
  const conversationContext = formatConversationHistory(messages);

  // Resource presence flags
  const hasNotebooks = state.notebookIds && state.notebookIds.length > 0;
  const hasDocuments = state.documentIds && state.documentIds.length > 0;
  // Ohne die Pastes, deren Volltext ganz im Prompt steht (#5406).
  const documentChatToSearch = documentChatIdsToSearch(state);
  const hasDocumentChat = documentChatToSearch.length > 0;
  const hasWolkeFiles = state.wolkeFiles && state.wolkeFiles.length > 0;
  const hasConnectFiles = state.connectFiles && state.connectFiles.length > 0;
  const hasNotebookSources = (state.notebookSources?.length ?? 0) > 0;
  const hasBoards = state.boardIds && state.boardIds.length > 0;
  // Live board open in the boards-editor surface. Primary context, NOT a
  // retrieval mention — its id is deliberately NOT injected into boardIds, so
  // `hasBoards` stays false here and the legacy server-side modify_board path
  // cannot fire on the board page. @board mentions in /chat still hit modify_board.
  const hasCurrentBoard = !!state.currentBoard;
  // Open document in the docs-editor is primary context, not retrieval scope.
  // Distinct from documentChatIds — we do NOT force-route to search for it.
  const hasCurrentDocument = !!state.currentDocument;
  // Strip the open document from docMentionIds — when both are set for the
  // same doc, they convey the same fact. Counting the doc twice causes the
  // "Collaborative document mention → direct intent" branch below to win
  // over the "currentDocument → edit_current_doc" branch, which silently
  // drops the user's edit request. The docs-editor surface is authoritative
  // for the open doc; @-mentions of OTHER docs still flow through normally.
  const dedupedDocMentionIds = state.currentDocument?.id
    ? (state.docMentionIds ?? []).filter((id) => id !== state.currentDocument!.id)
    : (state.docMentionIds ?? []);
  const hasDocMentions = dedupedDocMentionIds.length > 0;
  const hasAttachmentContext = !!state.attachmentContext;
  const hasImageAttachments = state.imageAttachments && state.imageAttachments.length > 0;
  const hasAnyDocuments =
    hasDocumentChat ||
    hasDocuments ||
    hasNotebookSources ||
    hasAttachmentContext ||
    hasCurrentDocument;
  // @sheet mentions. currentDocument is shared with docs/presentations, so a
  // sheet open in its own editor is already covered by hasCurrentDocument.
  const hasSheetMentions = state.sheetIds && state.sheetIds.length > 0;

  return {
    state,
    startTime,
    messages,
    userContent,
    askText: state.lastUserTextNoMentions ?? userContent,
    conversationContext,
    topicalContext: formatTopicalContext(state),
    temporal: analyzeTemporality(userContent),
    complexity: detectComplexity(userContent),
    hasNotebooks,
    hasDocuments,
    documentChatToSearch,
    hasDocumentChat,
    hasWolkeFiles,
    hasConnectFiles,
    hasNotebookSources,
    hasBoards,
    hasCurrentBoard,
    hasCurrentDocument,
    hasDocMentions,
    hasAttachmentContext,
    hasImageAttachments,
    hasAnyDocuments,
    hasSheetMentions,
    isLongPaste: userContent.length > NOUN_TRIGGER_MAX_LENGTH,
    threadArtifact: once(() => pickThreadArtifact(state, userContent, editTarget)),
    heuristicVerdict: once(() => assessHeuristic(state, userContent, conversationContext)),
    generationScope: once(async () => {
      // A PROHIBITION never reaches the resolver. `isNegatedArtifactRequest` already
      // KNOWS the answer, and letting a model re-decide it would trade a
      // deterministic guarantee for a probable one — on the one turn shape where
      // being wrong means minting the artifact the user forbade. Falling through
      // to Tier 4 also keeps the router's persistent-action gate in the path: it
      // only ever sees ARTIFACT intents, so an early `produktion` here would quietly
      // retire the gate instead of satisfying it.
      if (
        !GENERATION_SIGNAL.test(userContent) ||
        isNegatedArtifactRequest(userContent, GENERATION_SIGNAL)
      ) {
        return 'not_asked';
      }
      return resolveGenerationScope({ userContent, conversationContext });
    }),
  };
}

/**
 * Compact topic hint from the open document so the query optimizer can resolve
 * anaphora like "dieses Dokument" to a concrete subject. Heuristic only (no LLM)
 * — the classifier path is latency-sensitive. Caps the excerpt so it stays a
 * hint, not a full document dump.
 */
function extractDocumentTopicHint(
  currentDocument: NonNullable<ChatGraphState['currentDocument']>
): string {
  const excerpt = currentDocument.markdown
    .replace(/```[\s\S]*?```/g, ' ') // fenced code blocks
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links/images → label text
    .replace(/[#>*_`~|-]/g, ' ') // markdown punctuation
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  const title = currentDocument.title?.trim();
  if (title) return `"${title}" — ${excerpt}`;
  return excerpt || 'das geöffnete Dokument';
}

/**
 * Compact topical hint for the query optimizer so anaphoric pronouns
 * ("dazu", "dies", "darüber", "dieses Dokument") can resolve to a concrete
 * subject. Skips `documentChat` — that anchor lives in its own classifier
 * branch above.
 */
function formatTopicalContext(state: ChatGraphState): string | null {
  const lines = getActiveAnchors(state).flatMap((a): string[] => {
    switch (a.kind) {
      case 'currentDocument':
        return state.currentDocument
          ? [
              `- Aktuell geöffnetes Dokument — Inhalt: "${extractDocumentTopicHint(state.currentDocument)}"`,
            ]
          : [];
      case 'documentMention':
        return [`- Referenzierte Dokumente: ${a.titles.map((t) => `"${t}"`).join(', ')}`];
      case 'board':
        return ['- Ein Board ist referenziert (siehe Boardkontext im Gespräch).'];
      case 'attachment':
        return ['- Hochgeladene Datei(en) liegen vor.'];
      case 'paste':
        return ['- Die Person hat Text in ihre Nachricht eingefügt.'];
      case 'image':
        return [`- Bilder angehängt: ${a.names.join(', ')}`];
      case 'documentChat':
        return [];
    }
  });

  if (lines.length === 0) return null;
  return `Themenkontext (zur Auflösung von "dazu", "dies" etc.):\n${lines.join('\n')}`;
}

/**
 * Which of the thread's artifacts this turn is about.
 *
 * With at most one artifact the answer is `lastToolContext` and no model is
 * involved — that is the overwhelmingly common case and it stays free. The
 * resolver exists for the one shape a single slot cannot express: a thread that
 * made a document AND a sharepic, where `last_tool_context` remembers only the
 * newest and "kürze die Begründung auf die Hälfte" has no door back to the
 * document. `getLastSharepicVariant` reading a single message was the same class
 * of bug one level down.
 *
 * Two gates keep the call rare and cheap. The message must look like an edit
 * instruction at all — otherwise the answer is "keines" by construction and the
 * model adds nothing. And `null` (no pick, failure, timeout) falls back to
 * today's behaviour rather than to "no artifact": this function may only ever
 * REDIRECT a follow-up, never suppress one.
 */
async function pickThreadArtifact(
  state: ChatGraphState,
  userContent: string,
  editTarget: EditTargetPick
): Promise<ThreadToolContext | null> {
  const fallback = state.lastToolContext ?? null;
  const artifacts = state.threadArtifacts ?? [];
  if (artifacts.length < 2 || userContent.length === 0) return fallback;

  const looksReferential =
    DOC_MODIFY_PATTERN.test(userContent) ||
    hasImageEditVerb(userContent) ||
    isImageRegenRequest(userContent) ||
    isSharepicEditInstruction(userContent);
  if (!looksReferential) return fallback;

  const index = await resolveEditTarget({ userContent, artifacts });
  const picked = index == null ? null : (artifacts[index] ?? null);
  editTarget.picked = picked;
  return picked ?? fallback;
}

function assessHeuristic(
  state: ChatGraphState,
  userContent: string,
  conversationContext: string | null
): HeuristicVerdict {
  // Ein „ja" auf das Vorlagen-Angebot der Antwort davor ist die Designfrage
  // selbst (`examples`, wie „welche Vorlage passt?") — erst dort erzwingt der
  // Loop den Werkzeugaufruf. Vor dem Kurznachrichten-Zweig, denn „ja gern"
  // ist kürzer als zehn Zeichen und liefe sonst als `direct` ohne Werkzeuge.
  const lastAssistantText = extractMessageText(
    state.messages.filter((m) => m.role === 'assistant').pop()?.content
  );
  const heuristic: HeuristicResult = acceptsVorlagenOffer(userContent, lastAssistantText)
    ? {
        intent: 'examples',
        searchQuery: null,
        reasoning: 'Accepts the offer to show Sharepic-Vorlagen',
        confidence: 0.8,
      }
    : heuristicClassify(userContent, {
        hasTabularAttachment: state.hasTabularAttachment ?? false,
        hasSheetFile: state.hasSheetFile ?? false,
        sitesEntitled: state.sitesEntitled === true,
      });

  // Both penalties were written to "force the LLM tier". That tier is gone
  // (the dispositions series deleted Tier 4), so what they do NOW is hold the
  // turn back from the Tier-3 early return below and let it walk the rest of
  // the ladder — 3.4, the loop demotion, the generation scope, the residual.
  // That is still a defensible effect, and it is the only one, so the names
  // and the log lines say it. Nothing about the behaviour changes here; what
  // changes is that reading the log no longer suggests a call that never
  // happens (a live log full of "forcing LLM (0.80 → 0.50)" immediately
  // followed by "LLM skipped" cost real debugging time on 02.08.2026).
  const isSearchIntent = !NON_SEARCH_INTENTS.has(heuristic.intent);
  const needsDecomposition = isSearchIntent && looksMultiTopic(userContent);

  // A short message inside a running conversation carries no signal of its own,
  // so a confident NON-prose verdict (artifact, gated) is held back from the
  // Tier-3 early return. This penalty is all that is left of `isVagueFollowup`:
  // it no longer feeds `selfContained` (deleted) and decides nothing about prose
  // — every prose verdict goes to the loop regardless. Dropping it flipped three
  // artifact and one gated census verdict, which this change must not do.
  const isVagueFollowup = conversationContext && userContent.split(/\s+/).length <= 8;
  const effectiveConfidence =
    heuristic.confidence - (needsDecomposition ? 0.3 : 0) - (isVagueFollowup ? 0.25 : 0);

  return { heuristic, needsDecomposition, isVagueFollowup, effectiveConfidence };
}
