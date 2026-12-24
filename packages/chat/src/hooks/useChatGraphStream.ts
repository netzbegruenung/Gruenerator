/**
 * useChatGraphStream Hook
 *
 * Custom hook for streaming chat responses with SSE progress events.
 * Uses ChatAdapter for platform-agnostic API communication.
 */

import { sharepicVariantSchema } from '@gruenerator/contracts';
import { useState, useCallback, useRef } from 'react';

import { parseSSELine } from '../lib/sseParser';
import { ARTIFACT_STAGE_INTENTS } from '../lib/toolMappings';
import { useChatConfigStore } from '../stores/chatConfigStore';

import type { ProcessedFile } from '../lib/fileUtils';
import type {
  ChatCitation,
  GeneratedImagePayload,
  SearchResultPayload,
  SearchImagePayload,
  ChartPayload,
  ArtifactPayload,
  ComputePayload,
  SearchIntent,
  SharepicVariant,
} from '@gruenerator/contracts';

export type ProgressStage =
  | 'idle'
  | 'classifying'
  | 'searching'
  // Ein Artefakt entsteht (PDF, Präsentation, Tabelle, Dokument, Board). Eigene
  // Stufe, weil sie die längste ist: die Erzeugung ist ein zweiter,
  // strukturierter Modellaufruf über einen langen Auftrag. Ohne sie fielen genau
  // diese Turns auf `searching` zurück, und die Zeile sagte drei Minuten lang
  // „Durchsuche …" — live am 02.08.2026 auch in einem Turn, in dem gar keine
  // Suchwerkzeuge montiert waren, weil die Person neue Recherche ausgeschlossen
  // hatte. Die Anzeige behauptete damit einen Regelbruch, den es nicht gab.
  | 'generating_artifact'
  | 'summarizing'
  | 'generating_image'
  | 'generating'
  | 'complete'
  | 'error';

// Canonical value lists live in @gruenerator/contracts (searchIntentSchema /
// sharepicVariantSchema) — the same source the backend derives its types
// from, so the two sides of the stream can't drift.
export type { SearchIntent, SharepicVariant };

export interface SharepicData {
  variants: SharepicVariant[];
}

/**
 * Validate raw sharepic variants arriving from the SSE stream or persisted
 * thread metadata against the canonical `sharepicVariantSchema`. Drops any
 * malformed variant (unknown canvasType, missing id/initialProps) so it can
 * never reach the studio handoff and crash the canvas mint — one bad variant
 * drops alone instead of killing the whole set. Returns `null` when nothing
 * valid remains.
 */
export function coerceSharepicVariants(raw: unknown): SharepicVariant[] | null {
  if (!Array.isArray(raw)) return null;
  const valid: SharepicVariant[] = [];
  for (const item of raw) {
    const parsed = sharepicVariantSchema.safeParse(item);
    if (!parsed.success) {
      console.warn('[sharepic] Dropping invalid variant:', parsed.error.issues[0], item);
      continue;
    }
    valid.push(parsed.data);
  }
  return valid.length > 0 ? valid : null;
}

/**
 * Wire shapes for the `chart_data` and `artifact` SSE events, derived from the
 * canonical Zod schemas in @gruenerator/contracts (chatStreamEvents) — the same
 * single source of truth the server uses. Re-exported under the chat-local names
 * `ChartData`/`ArtifactData` that the rest of the package already imports.
 */
export type { ChartPayload as ChartData, ArtifactPayload as ArtifactData };

/**
 * Wire shape for the `compute` SSE event — the deterministic calculation result
 * rendered as an inline "Berechnung" card. Same single source of truth
 * (@gruenerator/contracts) the server uses.
 */
export type { ComputePayload as ComputeData };

// Wire shape from @gruenerator/contracts (chatStreamEvents) plus the
// client-side sharepic attachment stamped on after parsing. The style union
// previously drifted from the server's ('sharepic' vs 'universal') — the
// contracts schema is now the single source.
export interface GeneratedImage extends GeneratedImagePayload {
  sharepicData?: SharepicData;
}

export interface ProgressStep {
  stage: ProgressStage;
  label: string;
  status: 'pending' | 'in-progress' | 'completed' | 'failed';
  completedAt?: number;
  /** Identität des Schritts, wo die Stufe sie nicht trägt: mehrere Schritte
   *  teilen sich eine Stufe und dürfen sich trotzdem nicht überschreiben.
   *  Ohne Angabe IST die Stufe die Identität. */
  key?: string;
}

export interface MemoryContextInfo {
  memoryCount: number;
  memories: Array<{ content: string; category: string | null }>;
  isPersona: boolean;
}

/**
 * Server-side model fallback notification. Logged in the browser console for
 * debugging, NOT surfaced in the UI — the response continues seamlessly from
 * the user's perspective.
 */
export interface FallbackInfo {
  from: { id: string; name: string };
  to: { id: string; name: string };
  reason: 'first_token_timeout' | 'empty_completion' | 'upstream_error';
}

export interface ChatProgress {
  stage: ProgressStage;
  message: string;
  intent?: SearchIntent;
  resultCount?: number;
  reasoning?: string;
  steps?: ProgressStep[];
  memoryContext?: MemoryContextInfo;
  /**
   * A sharepic is on its way: from the order (or the tool call) until its
   * picture arrives or the draft fails. The stage cannot say that — searches
   * and the turn's own sentence move it — and the placeholder must not blink.
   */
  sharepicPending?: boolean;
  /** Live split-gather narration sentences awaiting a tool card to land on.
   *  Rendered as the paced status line until the next `tool_step_start`
   *  associates them with a card. Cleared when synthesis text starts. */
  pendingNarration?: string[];
}

/**
 * Derived from the wire schema, not written alongside it. The hand-kept twin
 * this replaces had silently fallen behind by one field (`documentSourceId`,
 * which carries the per-document fan-out grouping for multi-document chats) —
 * the exact drift a duplicated shape invites.
 */
export type Citation = ChatCitation;

// Wire shape shared with apps/api sseHelpers via @gruenerator/contracts.
export type SearchResult = SearchResultPayload;

/**
 * An image hit from the web search.
 *
 * Shown as a thumbnail ONLY via `proxyUrl` (same-origin, signed, short-lived);
 * with no proxy handle it stays the named link it used to be. Never rendered
 * from `url` — see `SearchImagesSection`.
 */
export type SearchImage = SearchImagePayload;

export interface StreamMetadata {
  intent: SearchIntent;
  searchCount: number;
  totalTimeMs: number;
  classificationTimeMs?: number;
  searchTimeMs?: number;
  /** Langfuse trace id for this turn — target for thumbs up/down feedback scoring. */
  traceId?: string;
  /** Rezept-Attribution: welche Schreibvorgabe(n) diesen Turn geformt haben —
   *  Titel + Mention, dezent unter der Antwort ausgewiesen (AssistantMessage). */
  recipesUsed?: { mention: string; title: string; source?: 'system' | 'user' }[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  metadata?: {
    citations?: Citation[];
    searchResults?: SearchResult[];
    intent?: SearchIntent;
    searchCount?: number;
    generatedImage?: GeneratedImage;
  };
}

export interface UseChatGraphStreamOptions {
  agentId?: string;
  modelId?: string;
  enabledTools?: Record<string, boolean>;
  forcedTools?: string[];
  onThreadCreated?: (threadId: string) => void;
  onError?: (error: string) => void;
  onComplete?: (metadata: StreamMetadata) => void;
}

export interface UseChatGraphStreamReturn {
  messages: ChatMessage[];
  progress: ChatProgress;
  streamingText: string;
  streamingSearchResults: SearchResult[];
  streamingImage: GeneratedImage | null;
  isLoading: boolean;
  threadId: string | null;
  citations: Citation[];
  sendMessage: (content: string, attachments?: ProcessedFile[]) => Promise<void>;
  setMessages: (messages: ChatMessage[]) => void;
  setThreadId: (threadId: string | null) => void;
  clearMessages: () => void;
  abort: () => void;
}

export function useChatGraphStream(
  options: UseChatGraphStreamOptions = {}
): UseChatGraphStreamReturn {
  const { agentId, modelId, enabledTools, forcedTools, onThreadCreated, onError, onComplete } =
    options;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [progress, setProgress] = useState<ChatProgress>({
    stage: 'idle',
    message: '',
  });
  const [streamingText, setStreamingText] = useState('');
  const [streamingSearchResults, setStreamingSearchResults] = useState<SearchResult[]>([]);
  const [streamingImage, setStreamingImage] = useState<GeneratedImage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [citations, setCitations] = useState<Citation[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const abort = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setProgress({ stage: 'idle', message: '' });
    setStreamingText('');
    setStreamingSearchResults([]);
    setStreamingImage(null);
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setCitations([]);
    setThreadId(null);
  }, []);

  const sendMessage = useCallback(
    async (content: string, attachments?: ProcessedFile[]) => {
      if (!content.trim() || isLoading) return;

      const userMessage: ChatMessage = {
        id: `user_${Date.now()}`,
        role: 'user',
        content: content.trim(),
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsLoading(true);
      setStreamingText('');
      setStreamingImage(null);
      setProgress({ stage: 'classifying', message: 'Analysiere Anfrage...' });

      abortControllerRef.current = new AbortController();

      // Hoisted so the finally clause can cancel any pending paint frame
      // before resetting streamingText to '' (otherwise the rAF callback can
      // win the race and repaint stale text after we've cleared it).
      let pendingTextFlush: number | null = null;

      try {
        const allMessages = [...(messagesRef.current || []), userMessage];
        const formattedMessages = allMessages.map((m, idx) => {
          const parts: Array<
            | { type: 'text'; text: string }
            | { type: 'image'; image: string }
            | { type: 'file'; name: string; mimeType: string; data: string }
          > = [{ type: 'text' as const, text: m.content }];

          if (idx === allMessages.length - 1 && m.role === 'user' && attachments?.length) {
            for (const file of attachments) {
              if (file.isImage) {
                parts.push({ type: 'image' as const, image: file.data });
              } else {
                parts.push({
                  type: 'file' as const,
                  name: file.name,
                  mimeType: file.type,
                  data: file.data,
                });
              }
            }
          }

          return { id: m.id, role: m.role, parts };
        });

        const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
        const response = await configFetch(endpoints.chatStream, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: formattedMessages,
            agentId,
            threadId,
            enabledTools,
            modelId,
            forcedTools: forcedTools && forcedTools.length > 0 ? forcedTools : undefined,
            attachments: attachments || undefined,
          }),
          signal: abortControllerRef.current.signal,
        });

        if (!response.ok) {
          const errorData: unknown = await response.json().catch(() => ({}));
          const errorMessage =
            errorData && typeof errorData === 'object' && 'error' in errorData
              ? String((errorData as { error?: unknown }).error)
              : undefined;
          throw new Error(errorMessage || `HTTP error ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let buffer = '';
        const currentEvent = { type: '' };
        let accumulatedText = '';
        let receivedCitations: Citation[] = [];
        let receivedSearchResults: SearchResult[] = [];
        let receivedImage: GeneratedImage | null = null;
        let receivedMetadata: StreamMetadata | null = null;

        // rAF-batched flush for streaming text: collapses N token chunks
        // arriving within a paint frame into a single setState. Without this,
        // a 60 tok/s model triggers 60 re-renders/sec, which is the dominant
        // CPU cost on mid-range devices during streaming.
        const hasRaf = typeof requestAnimationFrame !== 'undefined';
        const scheduleTextFlush = () => {
          if (pendingTextFlush !== null) return;
          if (hasRaf) {
            pendingTextFlush = requestAnimationFrame(() => {
              pendingTextFlush = null;
              setStreamingText(accumulatedText);
            });
          } else {
            pendingTextFlush = setTimeout(() => {
              pendingTextFlush = null;
              setStreamingText(accumulatedText);
            }, 16) as unknown as number;
          }
        };
        const cancelTextFlush = () => {
          if (pendingTextFlush === null) return;
          if (hasRaf) cancelAnimationFrame(pendingTextFlush);
          else clearTimeout(pendingTextFlush as unknown as ReturnType<typeof setTimeout>);
          pendingTextFlush = null;
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const { event, data } = parseSSELine(line, currentEvent);

            if (!event || !data) continue;

            switch (event) {
              case 'thread_created': {
                const { threadId: tid } = data as { threadId: string };
                setThreadId(tid);
                onThreadCreated?.(tid);
                break;
              }

              case 'intent': {
                const { intent, message, reasoning } = data as {
                  intent: SearchIntent;
                  message: string;
                  reasoning?: string;
                };
                let stage: ProgressStage = 'searching';
                if (intent === 'produktion' || intent === 'direct' || intent === 'greeting') {
                  stage = 'generating';
                } else if (ARTIFACT_STAGE_INTENTS.has(intent)) {
                  stage = 'generating_artifact';
                } else if (intent === 'image' || intent === 'image_edit') {
                  stage = 'generating_image';
                } else if (intent === 'summary') {
                  stage = 'summarizing';
                }
                setProgress({
                  stage,
                  message,
                  intent,
                  reasoning,
                });
                break;
              }

              case 'search_start': {
                const { message } = data as { message: string };
                setProgress((prev) => ({
                  ...prev,
                  stage: 'searching',
                  message,
                }));
                break;
              }

              case 'search_complete': {
                const { message, resultCount, results } = data as {
                  message: string;
                  resultCount: number;
                  results?: SearchResult[];
                };
                if (results) {
                  receivedSearchResults = results;
                  setStreamingSearchResults(results);
                }
                setProgress((prev) => ({
                  ...prev,
                  stage: 'generating',
                  message,
                  resultCount,
                }));
                break;
              }

              case 'summary_start': {
                const { message } = data as { message: string };
                setProgress((prev) => ({
                  ...prev,
                  stage: 'summarizing',
                  message,
                }));
                break;
              }

              case 'summary_complete': {
                const { message } = data as { message: string };
                setProgress((prev) => ({
                  ...prev,
                  stage: 'generating',
                  message,
                }));
                break;
              }

              case 'image_start': {
                const { message } = data as { message: string };
                setProgress((prev) => ({
                  ...prev,
                  stage: 'generating_image',
                  message,
                }));
                break;
              }

              case 'image_complete': {
                const {
                  message,
                  image,
                  error: imageError,
                } = data as {
                  message: string;
                  image?: GeneratedImage;
                  error?: string;
                };
                if (image) {
                  receivedImage = image;
                  setStreamingImage(image);
                }
                setProgress((prev) => ({
                  ...prev,
                  stage: imageError ? 'error' : 'generating',
                  message,
                }));
                break;
              }

              case 'response_start': {
                const { message } = data as { message: string };
                setProgress((prev) => ({
                  ...prev,
                  stage: 'generating',
                  message,
                }));
                break;
              }

              case 'text_delta': {
                const { text } = data as { text: string };
                accumulatedText += text;
                scheduleTextFlush();
                break;
              }

              case 'fallback': {
                // Log-only — no user-visible UI. Response continues silently.
                const fallbackInfo = data as FallbackInfo;
                console.warn(
                  `[useChatGraphStream] Fallback: ${fallbackInfo.from.id} → ${fallbackInfo.to.id} (${fallbackInfo.reason})`
                );
                break;
              }

              case 'memory_context': {
                const memCtx = data as MemoryContextInfo;
                setProgress((prev) => ({
                  ...prev,
                  memoryContext: memCtx,
                }));
                break;
              }

              case 'done': {
                const {
                  citations: cit,
                  generatedImage: img,
                  metadata,
                } = data as {
                  threadId?: string;
                  citations?: Citation[];
                  generatedImage?: GeneratedImage;
                  metadata?: StreamMetadata;
                };
                if (cit) receivedCitations = cit;
                if (img) receivedImage = img;
                if (metadata) receivedMetadata = metadata;
                break;
              }

              case 'error': {
                const { error } = data as { error: string };
                throw new Error(error);
              }

              default:
                break;
            }
          }
        }

        // Final synchronous flush: cancel any pending rAF and paint the full
        // accumulated text in one shot so the streaming view matches the
        // persisted assistantMessage byte-for-byte before it's swapped in.
        cancelTextFlush();
        if (accumulatedText) setStreamingText(accumulatedText);

        if (accumulatedText || receivedImage) {
          const assistantMessage: ChatMessage = {
            id: `assistant_${Date.now()}`,
            role: 'assistant',
            content: accumulatedText,
            timestamp: Date.now(),
            metadata: {
              citations: receivedCitations,
              searchResults: receivedSearchResults.length > 0 ? receivedSearchResults : undefined,
              intent: receivedMetadata?.intent,
              searchCount: receivedMetadata?.searchCount,
              generatedImage: receivedImage || undefined,
            },
          };

          setMessages((prev) => [...prev, assistantMessage]);
          setCitations(receivedCitations);

          if (receivedMetadata) {
            onComplete?.(receivedMetadata);
          }
        }

        setProgress({ stage: 'complete', message: '' });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }

        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('[useChatGraphStream] Error:', errorMessage);
        setProgress({ stage: 'error', message: errorMessage });
        onError?.(errorMessage);
      } finally {
        if (pendingTextFlush !== null) {
          if (typeof cancelAnimationFrame !== 'undefined') {
            cancelAnimationFrame(pendingTextFlush);
          } else {
            clearTimeout(pendingTextFlush as unknown as ReturnType<typeof setTimeout>);
          }
          pendingTextFlush = null;
        }
        setIsLoading(false);
        setStreamingText('');
        setStreamingSearchResults([]);
        setStreamingImage(null);
        abortControllerRef.current = null;
      }
    },
    [
      threadId,
      agentId,
      modelId,
      enabledTools,
      forcedTools,
      isLoading,
      onThreadCreated,
      onComplete,
      onError,
    ]
  );

  return {
    messages,
    progress,
    streamingText,
    streamingSearchResults,
    streamingImage,
    isLoading,
    threadId,
    citations,
    sendMessage,
    setMessages,
    setThreadId,
    clearMessages,
    abort,
  };
}

export default useChatGraphStream;
