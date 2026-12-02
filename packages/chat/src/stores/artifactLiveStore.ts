import { create } from 'zustand';

import { useSharepicLiveStore, type ActiveSharepic } from './sharepicLiveStore';
import { useSocialPostLiveStore } from './socialPostLiveStore';

import type { ArtifactData } from '../hooks/useChatGraphStream';
import type {
  BrowserSessionScreenshot,
  BrowserSessionStatus,
  BrowserSessionStep,
} from '@gruenerator/contracts';

/**
 * Live state of the generic artifact (HTML/SVG) the user is viewing in the
 * docked side panel. Written by the SSE parser (`artifact` event) and by inline
 * artifact cards when the user re-opens one; read by ArtifactPanel.
 *
 * Modeled on sharepicLiveStore — the panel-docking UX is shared, but artifacts
 * are static renderables (no canvas/version machinery).
 */
export interface CodeArtifact extends ArtifactData {
  /** Stable id so a card can tell whether it is the currently-open artifact. */
  id: string;
}

/**
 * Client-only panel variant: an in-place preview of a generated sheet /
 * presentation / doc, opened from DocumentCreatedCard instead of a new tab.
 * Not part of the wire-level `artifact` SSE event — `documentId`/`subtype`/
 * `url` come straight off the `document_created` payload.
 */
export interface DocumentArtifact {
  id: string;
  type: 'document';
  documentId: string;
  subtype: string;
  title: string;
  url: string;
}

/**
 * A deep research run in progress, shown in the panel while it works.
 *
 * The only artifact that changes after it opens, hence `upsertResearchLog`
 * alongside the wholesale setter: the run emits one `research_log_start` and
 * then a stream of partial updates over several minutes. Steps merge by id —
 * the same step arrives twice, once `running` and once `done`.
 *
 * When the run finishes it produces a real document; `documentUrl` carries it so
 * the panel can hand over to the ordinary `document` view in place.
 */
export interface ResearchLogStep {
  id: string;
  label: string;
  status: 'running' | 'done' | 'failed';
}

export interface ResearchLogArtifact {
  id: string;
  type: 'research_log';
  title: string;
  /** The agent's plan (`write_todos`). Replaced wholesale on each update. */
  plan: ResearchLogStep[];
  /** Tool activity, in the order it first appeared. */
  steps: ResearchLogStep[];
  status: 'running' | 'done' | 'failed';
  documentUrl?: string;
  documentId?: string;
}

/**
 * A `website_erkunden` run in progress: the browser agent's steps with their
 * screenshots. Same shape of life as the research log — one start, then partial
 * updates. Steps merge by `n`, saved screenshots by `name`.
 */
export interface BrowserSessionArtifact {
  id: string;
  type: 'browser_session';
  title: string;
  startUrl: string;
  status: BrowserSessionStatus;
  steps: BrowserSessionStep[];
  screenshots: BrowserSessionScreenshot[];
  summary: string | null;
}

export type BrowserSessionPatch = Partial<Omit<BrowserSessionArtifact, 'id' | 'type'>>;

export type ActiveArtifact =
  CodeArtifact | DocumentArtifact | ResearchLogArtifact | BrowserSessionArtifact;

/** Was sich im Faden öffnen ließ: die Daten, mit denen sich das Artefakt wieder öffnen lässt. */
export type ThreadArtifactRef =
  { kind: 'artifact'; artifact: ActiveArtifact } | { kind: 'sharepic'; variant: ActiveSharepic };

export const THREAD_ARTIFACT_HISTORY_MAX = 12;

export function threadArtifactKey(ref: ThreadArtifactRef): string {
  return ref.kind === 'artifact' ? ref.artifact.id : ref.variant.variantId;
}

function pushHistory(history: ThreadArtifactRef[], ref: ThreadArtifactRef): ThreadArtifactRef[] {
  const key = threadArtifactKey(ref);
  return [ref, ...history.filter((r) => threadArtifactKey(r) !== key)].slice(
    0,
    THREAD_ARTIFACT_HISTORY_MAX
  );
}

/** Apply `merge` to the history entry of that id and type; same array if none matches. */
function patchHistory<T extends 'research_log' | 'browser_session'>(
  history: ThreadArtifactRef[],
  id: string,
  type: T,
  merge: (a: Extract<ActiveArtifact, { type: T }>) => Extract<ActiveArtifact, { type: T }>
): ThreadArtifactRef[] {
  let changed = false;
  const next = history.map((ref) => {
    if (ref.kind !== 'artifact' || ref.artifact.type !== type || ref.artifact.id !== id) return ref;
    changed = true;
    return {
      kind: 'artifact' as const,
      artifact: merge(ref.artifact as Extract<ActiveArtifact, { type: T }>),
    };
  });
  return changed ? next : history;
}

interface ArtifactLiveStore {
  activeArtifact: ActiveArtifact | null;
  /**
   * True while an ArtifactPanel is mounted somewhere in the tree. The panel is
   * only rendered on /chat; the cards that write activeArtifact also render in
   * the Sheets/Docs/Presentations assistant chats, where opening "into the
   * panel" would do nothing visible — they check this flag and fall back to a
   * plain link instead.
   */
  panelMounted: boolean;
  /**
   * A confirmed chat edit asks the panel to mark the changed passages in the
   * document docked there. The panel consumes it (null again); `nonce` makes
   * two identical requests distinct.
   */
  highlightRequest: { documentId: string; passages: string[]; nonce: number } | null;
  /** The document docked in the mounted panel (null: none). Written by ArtifactPanel. */
  panelDocumentId: string | null;
  setPanelDocumentId: (documentId: string | null) => void;
  /** No-op unless a panel is mounted with that document active: nobody else would consume it. */
  requestHighlight: (documentId: string, passages: string[]) => void;
  clearHighlightRequest: () => void;
  /**
   * True while die Chat-Spalte breit genug ist, dass die Schiene neben dem Faden
   * andockt statt sich über ihn zu legen. Geschrieben von der Chat-Seite, die
   * als Einzige die Shell-Box misst — das Fenster ist kein Ersatz dafür, es ist
   * um die App-Seitenleiste breiter als die Spalte.
   */
  panelDockable: boolean;
  /** Vollbild der Schiene; fällt mit dem Artefakt bzw. der Sharepic-Variante. */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  /** Artefakte dieses Fadens, das jüngste zuerst; Thread-Wechsel leert sie. */
  history: ThreadArtifactRef[];
  rememberSharepic: (variant: ActiveSharepic) => void;
  clearHistory: () => void;
  /** A revision supersedes a sharepic: its entry is replaced in place, under the new id. */
  replaceSharepic: (oldVariantId: string, variant: ActiveSharepic) => void;
  setActiveArtifact: (artifact: ActiveArtifact | null) => void;
  setPanelMounted: (mounted: boolean) => void;
  setPanelDockable: (dockable: boolean) => void;
  /**
   * Merge a partial research-log update into the open log.
   *
   * A no-op unless a research log with this id is the active artifact: late
   * updates from a run the user has already navigated away from must not
   * re-open the panel over whatever they are looking at now.
   */
  upsertResearchLog: (id: string, patch: Partial<Omit<ResearchLogArtifact, 'id' | 'type'>>) => void;
  /**
   * Merge a partial browser-session update into the open session. A no-op
   * unless that session is the active artifact (same reasoning as the log).
   */
  upsertBrowserSession: (id: string, patch: BrowserSessionPatch) => void;
}

/** Merge by id, preserving first-seen order; unknown ids append. */
function mergeSteps(current: ResearchLogStep[], incoming: ResearchLogStep[]): ResearchLogStep[] {
  if (incoming.length === 0) return current;
  const next = [...current];
  for (const step of incoming) {
    const at = next.findIndex((s) => s.id === step.id);
    if (at >= 0) next[at] = step;
    else next.push(step);
  }
  return next;
}

function mergeBy<T>(current: T[], incoming: T[], key: (item: T) => string | number): T[] {
  if (incoming.length === 0) return current;
  const next = [...current];
  for (const item of incoming) {
    const at = next.findIndex((c) => key(c) === key(item));
    if (at >= 0) next[at] = item;
    else next.push(item);
  }
  return next;
}

/**
 * Pure merge of a patch into a session; steps by `n`, screenshots by `name`.
 * Steps are kept sorted by `n` — the message copy in parseSSEStream sorts the
 * same way, so the panel and the reopened message never disagree on order.
 */
export function mergeBrowserSession(
  current: BrowserSessionArtifact,
  patch: BrowserSessionPatch
): BrowserSessionArtifact {
  return {
    ...current,
    ...patch,
    steps: [...mergeBy(current.steps, patch.steps ?? [], (s) => s.n)].sort((a, b) => a.n - b.n),
    screenshots: mergeBy(current.screenshots, patch.screenshots ?? [], (s) => s.name),
  };
}

/** A highlight request nobody picked up within this time is stale. */
export const HIGHLIGHT_REQUEST_TTL_MS = 30_000;

export const useArtifactLiveStore = create<ArtifactLiveStore>((set) => ({
  activeArtifact: null,
  panelMounted: false,
  highlightRequest: null,
  panelDocumentId: null,
  setPanelDocumentId: (documentId) => set({ panelDocumentId: documentId }),
  requestHighlight: (documentId, passages) =>
    set((state) =>
      state.panelMounted && state.panelDocumentId === documentId
        ? { highlightRequest: { documentId, passages, nonce: Date.now() } }
        : {}
    ),
  clearHighlightRequest: () => set({ highlightRequest: null }),
  setPanelMounted: (mounted) => set({ panelMounted: mounted }),
  panelDockable: false,
  setPanelDockable: (dockable) => set({ panelDockable: dockable }),
  expanded: false,
  setExpanded: (expanded) => set({ expanded }),
  history: [],
  rememberSharepic: (variant) =>
    set((state) => ({ history: pushHistory(state.history, { kind: 'sharepic', variant }) })),
  clearHistory: () => set({ history: [] }),
  replaceSharepic: (oldVariantId, variant) =>
    set((state) => {
      const at = state.history.findIndex(
        (r) => r.kind === 'sharepic' && r.variant.variantId === oldVariantId
      );
      if (at < 0) return state;
      const replacement: ThreadArtifactRef = { kind: 'sharepic', variant };
      const history = state.history
        .map((r, i) => (i === at ? replacement : r))
        .filter((r) => r === replacement || threadArtifactKey(r) !== variant.variantId);
      return { history };
    }),
  setActiveArtifact: (artifact) => {
    // Only one docked panel at a time: opening an artifact closes an active
    // sharepic (and the reverse lives in sharepicLiveStore.setActiveVariant).
    if (artifact && useSharepicLiveStore.getState().activeVariant) {
      useSharepicLiveStore.getState().setActiveVariant(null);
    }
    // A text-only post panel would otherwise render next to the artifact panel.
    if (artifact) useSocialPostLiveStore.getState().setActivePost(null);
    set((state) =>
      artifact
        ? {
            activeArtifact: artifact,
            history: pushHistory(state.history, { kind: 'artifact', artifact }),
          }
        : { activeArtifact: null, expanded: false }
    );
  },
  upsertResearchLog: (id, patch) =>
    set((state) => {
      const merge = (log: ResearchLogArtifact): ResearchLogArtifact => ({
        ...log,
        ...patch,
        plan: patch.plan ?? log.plan,
        steps: mergeSteps(log.steps, patch.steps ?? []),
      });
      const active = state.activeArtifact;
      const isActive = !!active && active.type === 'research_log' && active.id === id;
      const history = patchHistory(state.history, id, 'research_log', merge);
      if (!isActive && history === state.history) return state;
      return {
        history,
        ...(isActive ? { activeArtifact: merge(active) } : {}),
      };
    }),
  upsertBrowserSession: (id, patch) =>
    set((state) => {
      const merge = (s: BrowserSessionArtifact) => mergeBrowserSession(s, patch);
      const active = state.activeArtifact;
      const isActive = !!active && active.type === 'browser_session' && active.id === id;
      const history = patchHistory(state.history, id, 'browser_session', merge);
      if (!isActive && history === state.history) return state;
      return {
        history,
        ...(isActive ? { activeArtifact: merge(active) } : {}),
      };
    }),
}));

/**
 * Ob ein eingehendes Artefakt die Schiene von selbst aufziehen darf.
 *
 * Nur wo sie andockt: schafft die Spalte die 72rem nicht, liegt die Schiene über
 * dem Faden, und ein ungefragtes Aufziehen verdeckt die Antwort, die gerade
 * weiterläuft. Die Karte im Faden bleibt, ein Tipp darauf öffnet weiterhin.
 *
 * Gemessen wird nicht hier — der SSE-Parser kennt keine Layout-Box. Die
 * Chat-Seite misst ihre Shell und meldet das Ergebnis als `panelDockable`; das
 * ist dieselbe Messung, die über angedockt vs. überlagernd entscheidet. Wo
 * niemand meldet (React Native, Editor-Chats) bleibt es beim `false` aus dem
 * Anfangszustand: dort rendert keine Schiene.
 */
export function canAutoOpenArtifactPanel(): boolean {
  return useArtifactLiveStore.getState().panelDockable;
}

/** Ob die Schiene im Vollbild steht (für die Host-Seite, die ihr den Platz gibt). */
export function useArtifactPanelExpanded(): boolean {
  return useArtifactLiveStore((state) => state.expanded);
}

/**
 * Wechselt im Faden zu einem früheren Artefakt. Das Vollbild bleibt, wie es war:
 * der Weg über `setActiveVariant(null)` setzt es sonst zurück.
 */
export function openThreadArtifact(ref: ThreadArtifactRef): void {
  const artifacts = useArtifactLiveStore.getState();
  const expanded = artifacts.expanded;
  if (ref.kind === 'artifact') {
    artifacts.setActiveArtifact(ref.artifact);
  } else {
    artifacts.setActiveArtifact(null);
    useSharepicLiveStore.getState().setActiveVariant(ref.variant);
  }
  useArtifactLiveStore.getState().setExpanded(expanded);
}
