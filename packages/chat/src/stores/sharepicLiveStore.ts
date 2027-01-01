import {
  type CanvasTemplateType,
  type SharepicUpdatedEvent,
  type SharepicRegion,
  type SharepicVariant,
} from '@gruenerator/contracts';
import { create } from 'zustand';

import { useArtifactLiveStore } from './artifactLiveStore';

/**
 * Live state of chat sharepic variants that have been (or are being) edited.
 *
 * Written by the SSE parser (`sharepic_minted` / `sharepic_updated`) and by
 * card-mount rehydration; read by SharepicVariantCard for in-place re-renders
 * and by the model adapter to attach `currentSharepic` (the variant the user
 * marked active for chat editing) to outgoing requests.
 */
export interface SharepicLiveEntry {
  canvasId: string;
  /** Canonical template type; null while only the canvasId is known (mint). */
  canvasType: CanvasTemplateType | null;
  version: number | null;
  /** Full flat state of the latest version; null until first fetch/update. */
  state: Record<string, unknown> | null;
  /** Per-slide states for deck variants (slider); null for single sharepics. */
  pages?: Array<Record<string, unknown>> | null;
  summary?: string;
  /**
   * Set when the state changed through a real edit (SSE update / restore) —
   * NOT on mount rehydration. The card uploads its next successful head
   * render as the canvas thumbnail and clears the flag.
   */
  thumbnailDirty?: boolean;
}

export interface ActiveSharepic {
  variantId: string;
  canvasId: string | null;
  canvasType: CanvasTemplateType;
  /**
   * Render seed for surfaces that don't hold the original variant (the docked
   * artifact panel). Client-only — the request body maps the identifying
   * fields explicitly and never sends props.
   */
  initialProps: Record<string, unknown>;
  label?: string;
  /** First-slide text, the closest thing a sharepic has to a name (panel title). */
  altText?: string;
  /** Alt texts the person confirmed, keyed `<version>:<slide>` (persisted on the variant). */
  confirmedAlts?: Record<string, string>;
  /** Per-slide render seeds for deck variants (slider). */
  pages?: Array<Record<string, unknown>>;
}

interface SharepicLiveStore {
  /** variantId → live entry. */
  entries: Record<string, SharepicLiveEntry>;
  activeVariant: ActiveSharepic | null;
  /** „Bereich markieren“: the rectangle for the NEXT turn; sent once, then cleared. */
  markedRegion: SharepicRegion | null;
  setMarkedRegion: (region: SharepicRegion | null) => void;
  upsertEntry: (
    variantId: string,
    entry: Partial<SharepicLiveEntry> & { canvasId: string }
  ) => void;
  /** Forgets a variant's canvas entry — it no longer follows a canvas (quick edit let go of it). */
  dropEntry: (variantId: string) => void;
  setActiveVariant: (active: ActiveSharepic | null) => void;
  /**
   * A revision of the open card arrived (`sharepic_complete`, `revisionOf`):
   * the Sharepic-Modus moves onto it, so panel, badge and the next request's
   * `currentSharepic` all name the card the person now sees.
   */
  followRevision: (variants: readonly SharepicVariant[]) => void;
  clearThumbnailDirty: (variantId: string) => void;
}

export const useSharepicLiveStore = create<SharepicLiveStore>((set, get) => ({
  entries: {},
  activeVariant: null,
  markedRegion: null,

  setMarkedRegion: (region) => set({ markedRegion: region }),

  upsertEntry: (variantId, entry) => {
    const prev = get().entries[variantId];
    const next: SharepicLiveEntry = prev
      ? { ...prev, ...entry }
      : { canvasType: null, version: null, state: null, ...entry };
    set({ entries: { ...get().entries, [variantId]: next } });
    const active = get().activeVariant;
    if (active?.variantId === variantId && active.canvasId !== next.canvasId) {
      set({ activeVariant: { ...active, canvasId: next.canvasId } });
    }
  },

  dropEntry: (variantId) => {
    const { [variantId]: _dropped, ...rest } = get().entries;
    set({ entries: rest });
  },

  setActiveVariant: (active) => {
    // One docked panel at a time, and the cross-store calls live in the setter
    // only: artifactLiveStore imports this module too (cycle), so nothing may
    // touch the other store while the modules evaluate.
    const artifacts = useArtifactLiveStore.getState();
    if (!active) artifacts.setExpanded(false);
    else {
      if (artifacts.activeArtifact) artifacts.setActiveArtifact(null);
      artifacts.rememberSharepic(active);
    }
    // A mark belongs to the variant it was drawn on.
    const sameVariant = active?.variantId === get().activeVariant?.variantId;
    set({ activeVariant: active, ...(sameVariant ? {} : { markedRegion: null }) });
  },

  followRevision: (variants) => {
    const active = get().activeVariant;
    if (!active) return;
    const revision = variants.find((v) => v.initialProps.revisionOf === active.variantId);
    if (!revision) return;
    const next: ActiveSharepic = {
      variantId: revision.id,
      canvasId: revision.canvasId ?? null,
      canvasType: revision.canvasType,
      initialProps: revision.initialProps,
      ...(revision.label ? { label: revision.label } : {}),
      ...(revision.altText ? { altText: revision.altText } : {}),
      ...(revision.confirmedAlts ? { confirmedAlts: revision.confirmedAlts } : {}),
      ...(revision.pages ? { pages: revision.pages } : {}),
    };
    // Artifacts store: setter-only cross-store call (import cycle).
    useArtifactLiveStore.getState().replaceSharepic(active.variantId, next);
    set({ activeVariant: next, markedRegion: null });
  },

  clearThumbnailDirty: (variantId) => {
    const prev = get().entries[variantId];
    if (!prev?.thumbnailDirty) return;
    set({ entries: { ...get().entries, [variantId]: { ...prev, thumbnailDirty: false } } });
  },
}));

/**
 * A sharepic edit landed (`sharepic_updated`): the chat stream and the panel's
 * quick edit both feed the live entry through this one handler, so card, panel
 * and version chip follow either path identically.
 */
export function applySharepicUpdate(payload: SharepicUpdatedEvent): void {
  useSharepicLiveStore.getState().upsertEntry(payload.variantId, {
    canvasId: payload.canvasId,
    canvasType: payload.canvasType,
    version: payload.version,
    state: payload.state ?? null,
    ...(payload.pages ? { pages: payload.pages } : {}),
    summary: payload.summary,
    thumbnailDirty: true,
  });
}
