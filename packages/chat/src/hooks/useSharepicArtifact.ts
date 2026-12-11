import {
  getSharepicVariantLabel,
  isMintableCanvasType,
  parseSharepicChatProps,
  type SharepicMailBody,
} from '@gruenerator/contracts';
import { downloadDataUrl } from '@gruenerator/shared';
import { sendSharepicMail, sharepicMailSentMessage } from '@gruenerator/shared/api';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';

import { notifyError, notifySuccess, notifyWarning } from '../lib/notify';
import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';
import { useSharepicLiveStore } from '../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../stores/sharepicReviewStore';

import { getCachedSharepicRender, seedThumbnailCache } from './useSharepicThumbnail';

import type { SharepicVariant } from './useChatGraphStream';

export interface SharepicVersionEntry {
  version: number;
  summary: string | null;
}

/**
 * The server sends `label` with every variant; the fallback covers old threads
 * persisted before it did, and now reads the same table the server labels from.
 */
export function sharepicLabel(variant: Pick<SharepicVariant, 'label' | 'canvasType'>): string {
  if (variant.label) return variant.label;
  return isMintableCanvasType(variant.canvasType)
    ? getSharepicVariantLabel(variant.canvasType)
    : 'Sharepic';
}

/**
 * After a real edit (entry is thumbnail-dirty) the freshly rendered head PNG
 * doubles as the canvas thumbnail. Version previews never qualify, and the
 * flag is cleared up front — a failed upload is not worth a retry loop.
 * Clearing is synchronous, so when card and panel render the same variant
 * concurrently only the first completed render uploads.
 */
export function maybeUploadThumbnail(
  variantId: string,
  dataUrl: string,
  isVersionPreview: boolean
) {
  if (isVersionPreview) return;
  const store = useSharepicLiveStore.getState();
  const entry = store.entries[variantId];
  if (!entry?.thumbnailDirty || !entry.canvasId) return;
  const upload = useChatConfigStore.getState().updateSharepicThumbnail;
  if (!upload) return;
  store.clearThumbnailDirty(variantId);
  upload(entry.canvasId, dataUrl).catch((err) => {
    console.warn('[useSharepicArtifact] Thumbnail-Update fehlgeschlagen:', err);
  });
}

/**
 * Shared live-rendering + version logic for a chat sharepic variant. Used by
 * the inline message card AND the docked artifact panel — both render from
 * the same sharepicLiveStore entry, so SSE updates reach them identically.
 */
export function useSharepicArtifact(variant: SharepicVariant) {
  const live = useSharepicLiveStore((s) => s.entries[variant.id]);
  const isActiveForChat = useSharepicLiveStore((s) => s.activeVariant?.variantId === variant.id);
  const reviewedProps = useSharepicReviewStore((s) => s.reviewed[variant.id]);
  const isReviewing = useSharepicReviewStore((s) => s.checking[variant.id] === true);
  // The review's correction, until the variant is a canvas (then its state rules).
  const initialProps = reviewedProps ?? variant.initialProps;

  // Cache-first initial paint: the version-keyed render cache (shared with the
  // thumbnail strip) already holds the full-res head render, so a remount —
  // hero switch (keyed by variant id) or thread re-open — paints instantly
  // instead of showing a spinner through a fresh Konva render.
  const initialCached = getCachedSharepicRender(variant.id, live?.version ?? null);
  const [imageBase64, setImageBase64] = useState<string | null>(initialCached);
  const [isRendering, setIsRendering] = useState(initialCached == null);
  const [renderError, setRenderError] = useState(false);
  const [versions, setVersions] = useState<SharepicVersionEntry[] | null>(null);
  /** Version being previewed via the stepper; null = current head. */
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [viewState, setViewState] = useState<Record<string, unknown> | null>(null);
  const versionStateCache = useRef(new Map<number, Record<string, unknown>>());
  const hydratedRef = useRef(false);

  // A quick edit let go of the variant's canvas (`editorChangesDropped`): the
  // message still names it, and reading it would rehydrate the state before the edit.
  const detached = reviewedProps?.editorChangesDropped === true;
  const canvasId = live?.canvasId ?? (detached ? null : variant.canvasId) ?? null;
  const thumbnailPending = live?.thumbnailDirty === true && live?.canvasId != null;
  const headVersion = live?.version ?? null;
  const renderInput = viewState ?? live?.state ?? initialProps;

  // Render (and re-render after each chat edit / version step). renderInput
  // is the full flat state — StandaloneCanvas's createInitialState accepts it
  // in place of the original initialProps.
  //
  // Cache-first: during streaming the message metadata (and with it the
  // variant/renderInput identity) is recreated on every SSE tick, re-running
  // this effect. A version-keyed cache hit resolves those runs without
  // touching Konva — only a real content change (version bump / first render
  // / version preview) pays for a render.
  useEffect(() => {
    if (viewState == null) {
      const cached = getCachedSharepicRender(variant.id, headVersion);
      if (cached) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- reads a module-level render cache that only exists post-mount; paints the cached image without a Konva re-render
        setImageBase64(cached);
        setRenderError(false);
        setIsRendering(false);
        // The canvas id can land after the first render: the cached head still
        // becomes the canvas thumbnail.
        maybeUploadThumbnail(variant.id, cached, false);
        return undefined;
      }
    }
    let cancelled = false;
    const renderFn = useChatConfigStore.getState().renderSharepic;
    if (!renderFn) {
      setRenderError(true);
      setIsRendering(false);
      return undefined;
    }
    setIsRendering(true);
    renderFn(variant.canvasType, renderInput, { quality: 'preview' })
      .then((dataUrl) => {
        if (cancelled) return;
        if (dataUrl) {
          setImageBase64(dataUrl);
          setRenderError(false);
          maybeUploadThumbnail(variant.id, dataUrl, viewState != null);
          // Head renders double as strip thumbnails (version previews don't).
          if (viewState == null) seedThumbnailCache(variant.id, dataUrl);
        } else {
          setRenderError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setRenderError(true);
      })
      .finally(() => {
        if (!cancelled) setIsRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [variant.canvasType, variant.id, renderInput, viewState, headVersion, thumbnailPending]);

  // Thread-reload rehydration: a minted variant renders its CURRENT state
  // (which may have changed in the studio), not the stale initialProps.
  useEffect(() => {
    if (!canvasId || hydratedRef.current || live?.state) return;
    const fetchState = useChatConfigStore.getState().fetchSharepicState;
    if (!fetchState) return;
    hydratedRef.current = true;
    void fetchState(canvasId).then((result) => {
      if (!result) return;
      useSharepicLiveStore.getState().upsertEntry(variant.id, {
        canvasId,
        canvasType: variant.canvasType,
        version: result.version,
        state: result.state,
      });
    });
  }, [canvasId, live?.state, variant.id, variant.canvasType]);

  // New head version (chat edit applied) → drop any stale version preview.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets version-preview state when a new head lands (SSE edit); must not run during render
    setViewVersion(null);
    setViewState(null);
    setVersions(null);
  }, [headVersion]);

  const loadVersions = useCallback(async (): Promise<SharepicVersionEntry[]> => {
    if (versions) return versions;
    const fetchVersions = useChatConfigStore.getState().fetchSharepicVersions;
    if (!canvasId || !fetchVersions) return [];
    const list = await fetchVersions(canvasId).catch((err) => {
      console.warn('[useSharepicArtifact] Versionen laden fehlgeschlagen:', err);
      notifyError('Versionen konnten nicht geladen werden');
      return [];
    });
    const entries = list.map((v) => ({ version: v.version, summary: v.summary }));
    setVersions(entries);
    return entries;
  }, [canvasId, versions]);

  const stepToVersion = useCallback(
    async (direction: -1 | 1) => {
      if (!canvasId) return;
      const list = await loadVersions();
      if (list.length < 2) return;
      const ordered = [...list].sort((a, b) => a.version - b.version);
      const currentIdx =
        viewVersion == null
          ? ordered.length - 1
          : ordered.findIndex((v) => v.version === viewVersion);
      const nextIdx = Math.min(Math.max(currentIdx + direction, 0), ordered.length - 1);
      const target = ordered[nextIdx];
      if (!target) return;
      if (nextIdx === ordered.length - 1) {
        setViewVersion(null);
        setViewState(null);
        return;
      }
      const cached = versionStateCache.current.get(target.version);
      if (cached) {
        setViewVersion(target.version);
        setViewState(cached);
        return;
      }
      const fetchVersionState = useChatConfigStore.getState().fetchSharepicVersionState;
      if (!fetchVersionState) return;
      const state = await fetchVersionState(canvasId, target.version).catch((err) => {
        console.warn('[useSharepicArtifact] Version anzeigen fehlgeschlagen:', err);
        notifyError('Version konnte nicht angezeigt werden');
        return null;
      });
      if (state) {
        versionStateCache.current.set(target.version, state);
        setViewVersion(target.version);
        setViewState(state);
      }
    },
    [canvasId, loadVersions, viewVersion]
  );

  const restoreViewVersion = useCallback(async () => {
    if (!canvasId || viewVersion == null) return;
    const restore = useChatConfigStore.getState().restoreSharepicVersion;
    if (!restore) return;
    const result = await restore(canvasId, viewVersion).catch((err) => {
      console.warn('[useSharepicArtifact] Version wiederherstellen fehlgeschlagen:', err);
      notifyError('Version konnte nicht wiederhergestellt werden');
      return null;
    });
    if (result) {
      useSharepicLiveStore.getState().upsertEntry(variant.id, {
        canvasId,
        canvasType: variant.canvasType,
        version: result.version,
        state: result.state,
        thumbnailDirty: true,
      });
    }
  }, [canvasId, viewVersion, variant.id, variant.canvasType]);

  /** Makes this variant the chat's active one, which opens the side panel. */
  const activate = useCallback(() => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: variant.id,
      canvasId,
      canvasType: variant.canvasType,
      initialProps,
      ...(variant.label ? { label: variant.label } : {}),
      ...(variant.altText ? { altText: variant.altText } : {}),
      ...(variant.confirmedAlts ? { confirmedAlts: variant.confirmedAlts } : {}),
    });
  }, [
    variant.id,
    variant.canvasType,
    initialProps,
    variant.label,
    variant.altText,
    variant.confirmedAlts,
    canvasId,
  ]);

  const toggleActive = useCallback(() => {
    if (useSharepicLiveStore.getState().activeVariant?.variantId === variant.id) {
      useSharepicLiveStore.getState().setActiveVariant(null);
    } else {
      activate();
    }
  }, [variant.id, activate]);

  /**
   * Re-renders at export resolution before saving. What the card shows is a
   * preview — sized for a 420px slot, not for posting — so handing that file
   * to the user would quietly ship them a downscaled sharepic. Falls back to
   * the preview only if the full render fails, since a smaller file still
   * beats a dead button.
   */
  const download = useCallback(async () => {
    const renderFn = useChatConfigStore.getState().renderSharepic;
    const full = renderFn
      ? await renderFn(variant.canvasType, renderInput, { quality: 'full' }).catch(() => {
          notifyWarning('Sharepic wird in Vorschau-Auflösung geladen');
          return null;
        })
      : null;
    const href = full ?? imageBase64;
    if (!href) return;
    await downloadDataUrl(href, `sharepic-${variant.canvasType}.png`);
  }, [imageBase64, variant.canvasType, renderInput]);

  const openInStudio = useCallback(() => {
    const threadId = useAgentStore.getState().currentThreadId;
    useChatConfigStore.getState().onEditSharepic?.(
      {
        ...variant,
        initialProps: live?.state ?? initialProps,
        ...(canvasId ? { canvasId } : {}),
      },
      { threadId }
    );
  }, [variant, live?.state, initialProps, canvasId]);

  /**
   * „Per Mail senden“: the server renders and mails it to the person's own
   * address. A minted canvas is rendered from the canvas, so edits made in the
   * panel or the studio are in the mail; before that, the creator props are.
   * `null` when neither exists (a legacy, non-creator sharepic): no button.
   */
  const mailBody = useMemo<SharepicMailBody | null>(() => {
    if (canvasId) return { source: 'canvas', canvasId };
    const props = parseSharepicChatProps(initialProps);
    return props ? { source: 'creator', props, label: sharepicLabel(variant) } : null;
  }, [canvasId, initialProps, variant]);
  const [isMailing, setIsMailing] = useState(false);
  const sendByMail = useCallback(async () => {
    if (!mailBody || isMailing) return;
    setIsMailing(true);
    try {
      const result = await sendSharepicMail(mailBody);
      if (!result.ok) {
        notifyError('Sharepic nicht gesendet', result.error);
        return;
      }
      notifySuccess(sharepicMailSentMessage(result));
    } finally {
      setIsMailing(false);
    }
  }, [mailBody, isMailing]);

  const showStepper = canvasId != null && headVersion != null && headVersion > 1;

  return {
    imageBase64,
    isRendering,
    isReviewing,
    renderError,
    canvasId,
    headVersion,
    viewVersion,
    isActiveForChat,
    showStepper,
    label: sharepicLabel(variant),
    stepToVersion,
    restoreViewVersion,
    activate,
    toggleActive,
    download,
    openInStudio,
    canMail: mailBody != null,
    isMailing,
    sendByMail,
  };
}
