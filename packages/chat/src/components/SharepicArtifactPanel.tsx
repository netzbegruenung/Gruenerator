'use client';

import {
  getSharepicTemplateDescriptor,
  parseSharepicChatProps,
  SOCIAL_PLATFORM_INFO,
} from '@gruenerator/contracts';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared';
import { Button } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  ImageIcon,
  Loader2,
  Pencil,
  Play,
  Proportions,
  Scan,
  Share,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSharepicArtifact } from '../hooks/useSharepicArtifact';
import { useSliderDeckArtifact } from '../hooks/useSliderDeckArtifact';
import { notifyError } from '../lib/notify';
import { reportFriendSignal } from '../runtime/friendSignals';
import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';
import { useConfirmedAltText } from '../stores/sharepicAltStore';
import { useSharepicLiveStore, type ActiveSharepic } from '../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../stores/sharepicReviewStore';
import { useSocialPostLiveStore } from '../stores/socialPostLiveStore';

import { AltTextConfirm } from './artifact-panel/AltTextConfirm';
import {
  ArtifactPanelHeader,
  type ArtifactPanelAction,
} from './artifact-panel/ArtifactPanelHeader';
import { useArtifactSwitcherMenu } from './artifact-panel/ArtifactSwitcherMenu';
import { CreatorQuickEditPanel } from './artifact-panel/CreatorQuickEditPanel';
import { sharepicHeading } from './artifact-panel/panelKind';
import {
  MarkableImage,
  PanelStage,
  STAGE_IMAGE_CLASS,
  VersionChip,
} from './artifact-panel/PanelStage';
import { altTextKey, persistAltText } from './artifact-panel/persistAltText';
import { QuickEditPanel, type QuickEditMode } from './artifact-panel/QuickEditPanel';
import { SlideshowOverlay } from './artifact-panel/SlideshowOverlay';
import { CopyTextButton } from './message-parts/CopyTextButton';

import type { SharepicVariant } from '../hooks/useChatGraphStream';
import type { SharepicRegion, SocialPostPayload } from '@gruenerator/contracts';
import type { ReactNode } from 'react';

/**
 * Docked right-rail artifact view of the sharepic the user marked "active for
 * chat editing". While the inline card scrolls away during an iterative edit
 * session, this panel keeps the artifact pinned — the chat becomes the command
 * line. Renders nothing while no variant is active; hosts decide where (and at
 * which breakpoint) to dock it.
 */
export function SharepicArtifactPanel({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const active = useSharepicLiveStore((s) => s.activeVariant);
  const activePost = useSocialPostLiveStore((s) => s.activePost);
  if (!active && !activePost) return null;

  // Combined-post mode (EXPERIMENTAL): the post text docks above the sharepic
  // preview; without an active variant, a text-only panel renders instead.
  const postSection = activePost ? (
    <PanelPostSection key={activePost.postId} seed={activePost.post} showCopy={!!active} />
  ) : null;
  if (!active) {
    if (!activePost) return null;
    return (
      <PostOnlyPanel className={className} compact={compact} post={activePost.post}>
        {postSection}
      </PostOnlyPanel>
    );
  }
  // Key by variant so stepper/preview state never leaks across sharepics.
  if (active.pages && active.pages.length > 0) {
    return (
      <DeckPanelInner
        key={active.variantId}
        active={active}
        className={className}
        compact={compact}
        postSection={postSection}
      />
    );
  }
  return (
    <PanelInner
      key={active.variantId}
      active={active}
      className={className}
      compact={compact}
      postSection={postSection}
    />
  );
}

/** Secondary header actions of a canvas-backed panel: Teilen (when wired) + Im Studio öffnen. */
function useCanvasActions(
  canvasId: string | null,
  title: string,
  openInStudio: () => void
): ArtifactPanelAction[] {
  const openArtifactShare = useChatConfigStore((s) => s.openArtifactShare);
  return [
    ...(openArtifactShare && canvasId
      ? [
          {
            id: 'share',
            label: 'Teilen',
            icon: Share,
            onSelect: () => openArtifactShare({ kind: 'canvas' as const, canvasId, title }),
          },
        ]
      : []),
    { id: 'studio', label: 'Im Studio öffnen', icon: ExternalLink, onSelect: openInStudio },
  ];
}

/** „Bereich markieren“: draw mode + the header action that starts it. */
function useRegionMarking(page: number) {
  const [drawing, setDrawing] = useState(false);
  const region = useSharepicLiveStore((s) => s.markedRegion);
  const stop = useCallback(() => setDrawing(false), []);
  const onRegion = useCallback((r: SharepicRegion) => {
    useSharepicLiveStore.getState().setMarkedRegion(r);
    setDrawing(false);
  }, []);
  const action: ArtifactPanelAction = {
    id: 'mark-region',
    label: 'Bereich markieren',
    icon: Scan,
    onSelect: () => setDrawing(true),
  };
  return { action, markable: { drawing, page, region, onRegion, onCancel: stop } };
}

/** Clear BOTH artifact modes — the combined panel closes as one unit. */
function closePanel() {
  useSharepicLiveStore.getState().setActiveVariant(null);
  useSocialPostLiveStore.getState().setActivePost(null);
}

/**
 * Post-text block shared by the combined and text-only panel variants. Reads
 * the live head from the store (chat edits bump it via social_post_updated).
 */
function PanelPostSection({
  seed,
  showCopy = true,
}: {
  seed: SocialPostPayload;
  showCopy?: boolean;
}) {
  const live = useSocialPostLiveStore((s) => s.entries[seed.postId]) ?? seed;
  const info = SOCIAL_PLATFORM_INFO[live.platform] ?? SOCIAL_PLATFORM_INFO.generic;
  const overLimit = live.charCount > info.maxChars;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
        <span className="text-xs font-medium text-foreground">{info.label}-Post</span>
        <div className="flex items-center gap-1.5">
          <span
            className={
              overLimit
                ? 'text-xs font-medium tabular-nums text-red-600 dark:text-red-400'
                : 'text-xs tabular-nums text-foreground-muted'
            }
          >
            {live.charCount}/{info.maxChars}
          </span>
          {live.version > 1 && (
            <span className="text-xs text-foreground-muted">v{live.version}</span>
          )}
          {showCopy && (
            <CopyTextButton
              text={live.text}
              ariaLabel="Post-Text kopieren"
              className="rounded p-1 text-foreground-muted hover:bg-primary/10 hover:text-foreground"
            />
          )}
        </div>
      </div>
      <div className="max-h-48 overflow-y-auto whitespace-pre-wrap px-2.5 py-2 text-xs text-foreground">
        {live.text}
      </div>
    </div>
  );
}

function PostOnlyHeader({ seed, compact }: { seed: SocialPostPayload; compact: boolean }) {
  const live = useSocialPostLiveStore((s) => s.entries[seed.postId]) ?? seed;
  const info = SOCIAL_PLATFORM_INFO[live.platform] ?? SOCIAL_PLATFORM_INFO.generic;
  return (
    <ArtifactPanelHeader
      kind="social"
      title="Social-Post"
      subtitle={`${info.label}-Post`}
      primaryAction={
        <CopyTextButton
          text={live.text}
          ariaLabel="Post-Text kopieren"
          showLabel
          className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
        />
      }
      compact={compact}
      onClose={closePanel}
    />
  );
}

/** Panel shell for a post without an active sharepic variant. */
function PostOnlyPanel({
  className,
  compact,
  post,
  children,
}: {
  className?: string;
  compact: boolean;
  post: SocialPostPayload;
  children: ReactNode;
}) {
  return (
    <aside
      className={
        className ??
        'flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-border bg-background-alt'
      }
      aria-label="Aktiver Social-Media-Post"
    >
      <PostOnlyHeader seed={post} compact={compact} />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">{children}</div>
    </aside>
  );
}

/** The alt text confirmed for this image: this session's, else the one saved on the variant. */
function useConfirmedAlt(active: ActiveSharepic, key: string): string | null {
  return useConfirmedAltText(active.variantId, active.confirmedAlts, key);
}

function PanelInner({
  active,
  className,
  compact,
  postSection,
}: {
  active: ActiveSharepic;
  className?: string;
  compact: boolean;
  postSection?: ReactNode | null;
}) {
  const switcherMenu = useArtifactSwitcherMenu(active.variantId);
  const variant = useMemo<SharepicVariant>(
    () => ({
      id: active.variantId,
      canvasType: active.canvasType,
      initialProps: active.initialProps,
      ...(active.label ? { label: active.label } : {}),
      ...(active.altText ? { altText: active.altText } : {}),
      ...(active.confirmedAlts ? { confirmedAlts: active.confirmedAlts } : {}),
      ...(active.canvasId ? { canvasId: active.canvasId } : {}),
    }),
    [active]
  );

  const {
    imageBase64,
    isRendering,
    renderError,
    headVersion,
    viewVersion,
    showStepper,
    label,
    stepToVersion,
    restoreViewVersion,
    download,
    openInStudio,
    canvasId,
  } = useSharepicArtifact(variant);
  const marking = useRegionMarking(0);
  const queryClient = useQueryClient();
  // Signale nur im Thread eines Friends, kein Rauschen aus normalen Chats.
  const reportIfFriendThread = (kind: 'downloaded' | 'opened_editor') => {
    const currentThreadId = useAgentStore.getState().currentThreadId;
    const friends = queryClient.getQueryData<{ threadId: string | null }[]>(FRIENDS_LIST_KEY);
    if (!currentThreadId || !friends?.some((f) => f.threadId === currentThreadId)) return;
    reportFriendSignal({ kind, variantId: active.variantId, threadId: currentThreadId });
  };
  const openInStudioReported = () => {
    openInStudio();
    reportIfFriendThread('opened_editor');
  };
  const baseActions = useCanvasActions(canvasId, label, openInStudioReported);
  const [quickEdit, setQuickEdit] = useState<QuickEditMode | null>(null);
  const liveEntry = useSharepicLiveStore((s) => s.entries[active.variantId]);
  const liveState = liveEntry?.state;
  const editCanvasId = canvasId ?? liveEntry?.canvasId ?? null;
  const hasQuickEditHook = useChatConfigStore((s) => !!s.applySharepicOps);
  const descriptor = getSharepicTemplateDescriptor(active.canvasType);
  // A chat creator sharepic (freeform*) has no template descriptor: its texts come
  // from the creator spec and the thread's persisted spec is what gets edited.
  const reviewedProps = useSharepicReviewStore((s) => s.reviewed[active.variantId]);
  const creatorProps = reviewedProps ?? active.initialProps;
  const isCreator = !descriptor && parseSharepicChatProps(creatorProps) !== null;
  const hasCreatorHook = useChatConfigStore((s) => !!s.quickEditCreatorSharepic);
  const threadId = useAgentStore((s) => s.currentThreadId);
  const canQuickEdit =
    (hasQuickEditHook && !!descriptor && !descriptor.deck) ||
    (hasCreatorHook && isCreator && !!threadId);
  // A quick edit writes onto the head: not while an older version is on screen.
  const viewingOlder = viewVersion != null;
  // A variant that is not a canvas yet is minted the first time quick edit opens,
  // through the same call „Im Studio öffnen" makes.
  const openQuickEdit = async (mode: QuickEditMode) => {
    if (!editCanvasId && !isCreator) {
      const { mintSharepicCanvas } = useChatConfigStore.getState();
      const threadId = useAgentStore.getState().currentThreadId;
      if (!mintSharepicCanvas || !threadId) {
        notifyError('Sharepic konnte nicht geöffnet werden — bitte Chat neu laden.');
        return;
      }
      try {
        const minted = await mintSharepicCanvas(variant, threadId);
        useSharepicLiveStore
          .getState()
          .upsertEntry(active.variantId, { canvasId: minted, canvasType: active.canvasType });
        reportIfFriendThread('opened_editor');
      } catch {
        notifyError('Sharepic konnte nicht geöffnet werden — bitte erneut versuchen.');
        return;
      }
    }
    setQuickEdit(mode);
  };
  const canvasActions: ArtifactPanelAction[] = canQuickEdit
    ? [
        marking.action,
        {
          id: 'edit-text',
          label: 'Text bearbeiten',
          icon: Pencil,
          disabled: viewingOlder,
          onSelect: () => void openQuickEdit('text'),
        },
        ...(descriptor?.backgroundImage || isCreator
          ? [
              {
                id: 'edit-background',
                label: 'Hintergrund tauschen',
                icon: ImageIcon,
                disabled: viewingOlder,
                onSelect: () => void openQuickEdit('background'),
              },
            ]
          : []),
        // Only a creator spec knows its size; a template canvas has a fixed one (#6220).
        ...(isCreator
          ? [
              {
                id: 'edit-size',
                label: 'Größe ändern',
                icon: Proportions,
                disabled: viewingOlder,
                onSelect: () => void openQuickEdit('size'),
              },
            ]
          : []),
        ...baseActions,
      ]
    : [marking.action, ...baseActions];
  const heading = sharepicHeading(active, 'Sharepic');
  // Gilt nur für den Stand, für den er bestätigt wurde: eine neue Version
  // bekommt einen neuen Vorschlag (der Schlüssel unten setzt das Feld zurück).
  // Keyed on the version on screen: stepping to another version shows another image.
  const altVersion = viewVersion ?? headVersion ?? 0;
  const altKey = `${active.variantId}:${altTextKey(altVersion, 0)}`;
  const confirmedAlt = useConfirmedAlt(active, altTextKey(altVersion, 0));
  const altText = confirmedAlt ?? `${label}-Sharepic`;

  return (
    <aside
      className={
        className ??
        'flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-border bg-background-alt'
      }
      aria-label={`Aktives Sharepic: ${label}`}
    >
      <ArtifactPanelHeader
        kind="sharepic"
        title={heading.title}
        menu={switcherMenu}
        subtitle={heading.revised ? 'Sharepic · überarbeitet' : 'Sharepic'}
        primaryAction={
          <Button
            variant="brand"
            size="brand-sm"
            onClick={() =>
              void download().then((done) => {
                if (done) reportIfFriendThread('downloaded');
              })
            }
          >
            Herunterladen
          </Button>
        }
        actions={canvasActions}
        compact={compact}
        onClose={closePanel}
      />

      <PanelStage
        versionChip={
          showStepper ? (
            <VersionChip
              viewVersion={viewVersion}
              headVersion={headVersion ?? 1}
              onStep={(d) => void stepToVersion(d)}
              onRestore={viewVersion != null ? () => void restoreViewVersion() : null}
            />
          ) : null
        }
      >
        {quickEdit && isCreator && threadId ? (
          <CreatorQuickEditPanel
            key={`${active.variantId}:${quickEdit}`}
            threadId={threadId}
            variantId={active.variantId}
            props={creatorProps}
            mode={quickEdit}
            canvasType={active.canvasType}
            canvasBound={!!editCanvasId}
            onClose={() => setQuickEdit(null)}
          />
        ) : quickEdit && editCanvasId ? (
          <QuickEditPanel
            key={`${active.variantId}:${quickEdit}`}
            variantId={active.variantId}
            canvasId={editCanvasId}
            canvasType={active.canvasType}
            mode={quickEdit}
            values={liveState ?? active.initialProps}
            onClose={() => setQuickEdit(null)}
          />
        ) : null}
        {postSection}
        {renderError ? (
          <div className="rounded-lg border border-border bg-background p-4 text-sm text-foreground-muted">
            Sharepic-Vorschau konnte nicht gerendert werden.
            <button onClick={openInStudioReported} className="ml-2 text-primary hover:underline">
              Im Editor öffnen
            </button>
          </div>
        ) : (
          <>
            {isRendering && !imageBase64 && (
              <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-foreground-muted" />
                  <span className="text-xs text-foreground-muted">Rendere {label}...</span>
                </div>
              </div>
            )}
            {imageBase64 && (
              <MarkableImage {...marking.markable}>
                <img
                  src={imageBase64}
                  alt={altText}
                  className={`${STAGE_IMAGE_CLASS} ${isRendering ? 'opacity-50' : 'opacity-100'}`}
                />
              </MarkableImage>
            )}
            {imageBase64 && !isRendering && (
              <AltTextConfirm
                key={altKey}
                imageBase64={imageBase64}
                texts={active.altText ? [active.altText] : []}
                initial={confirmedAlt}
                onConfirm={(text) => void persistAltText(active.variantId, altVersion, 0, text)}
              />
            )}
          </>
        )}
      </PanelStage>
    </aside>
  );
}

function DeckPanelInner({
  active,
  className,
  compact,
  postSection,
}: {
  active: ActiveSharepic;
  className?: string;
  compact: boolean;
  postSection?: ReactNode | null;
}) {
  const switcherMenu = useArtifactSwitcherMenu(active.variantId);
  const variant = useMemo<SharepicVariant>(
    () => ({
      id: active.variantId,
      canvasType: active.canvasType,
      initialProps: active.initialProps,
      ...(active.pages ? { pages: active.pages } : {}),
      ...(active.label ? { label: active.label } : {}),
      ...(active.altText ? { altText: active.altText } : {}),
      ...(active.confirmedAlts ? { confirmedAlts: active.confirmedAlts } : {}),
      ...(active.canvasId ? { canvasId: active.canvasId } : {}),
    }),
    [active]
  );

  const {
    imageBase64,
    imageAltText,
    isRendering,
    renderError,
    isExporting,
    slideCount,
    renderSlide,
    selectedIndex,
    selectSlide,
    slideThumbnail,
    requestThumbnails,
    headVersion,
    viewVersion,
    showStepper,
    canDownloadZip,
    stepToVersion,
    restoreViewVersion,
    downloadZip,
    openInStudio,
    canvasId,
  } = useSliderDeckArtifact(variant);
  const deckHeading = sharepicHeading(active, 'Karussell');
  // One confirmed alt text per slide and version: another slide or version is
  // another image, so a text confirmed for one must not follow to the next.
  const altVersion = viewVersion ?? headVersion ?? 0;
  const altKey = `${active.variantId}:${altTextKey(altVersion, selectedIndex)}`;
  const confirmedAlt = useConfirmedAlt(active, altTextKey(altVersion, selectedIndex));
  const slideAlt = confirmedAlt ?? imageAltText;
  const [presenting, setPresenting] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const marking = useRegionMarking(selectedIndex);
  const studioActions = useCanvasActions(canvasId, deckHeading.title, openInStudio);
  const baseActions = [marking.action, ...studioActions];
  const canvasActions: ArtifactPanelAction[] =
    slideCount >= 2
      ? [
          { id: 'present', label: 'Abspielen', icon: Play, onSelect: () => setPresenting(true) },
          ...baseActions,
        ]
      : baseActions;

  useEffect(() => {
    requestThumbnails();
  }, [requestThumbnails]);

  return (
    <aside
      ref={asideRef}
      className={
        className ??
        'flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-border bg-background-alt'
      }
      aria-label="Aktives Karussell"
    >
      <ArtifactPanelHeader
        kind="karussell"
        title={deckHeading.title}
        menu={switcherMenu}
        subtitle={`${deckHeading.title === 'Karussell' ? '' : 'Karussell · '}${slideCount} Folien${
          deckHeading.revised ? ' · überarbeitet' : ''
        }`}
        primaryAction={
          canDownloadZip ? (
            <Button
              variant="brand"
              size="brand-sm"
              onClick={() => void downloadZip()}
              disabled={isExporting}
            >
              {isExporting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              Alle als ZIP
            </Button>
          ) : null
        }
        actions={canvasActions}
        compact={compact}
        onClose={closePanel}
      />

      <PanelStage
        versionChip={
          showStepper ? (
            <VersionChip
              viewVersion={viewVersion}
              headVersion={headVersion ?? 1}
              onStep={(d) => void stepToVersion(d)}
              onRestore={viewVersion != null ? () => void restoreViewVersion() : null}
            />
          ) : null
        }
        footer={
          slideCount > 1 ? (
            <SlideFilmstrip
              slideCount={slideCount}
              selectedIndex={selectedIndex}
              onSelect={selectSlide}
              thumbnail={slideThumbnail}
            />
          ) : null
        }
      >
        {postSection}
        {renderError ? (
          <div className="rounded-lg border border-border bg-background p-4 text-sm text-foreground-muted">
            Karussell-Vorschau konnte nicht gerendert werden.
            <button onClick={openInStudio} className="ml-2 text-primary hover:underline">
              Im Editor öffnen
            </button>
          </div>
        ) : (
          <>
            {isRendering && !imageBase64 && (
              <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-foreground-muted" />
                  <span className="text-xs text-foreground-muted">Rendere Karussell...</span>
                </div>
              </div>
            )}
            {imageBase64 && (
              <MarkableImage {...marking.markable}>
                <img
                  src={imageBase64}
                  alt={slideAlt}
                  className={`${STAGE_IMAGE_CLASS} ${isRendering ? 'opacity-50' : 'opacity-100'}`}
                />
              </MarkableImage>
            )}
            {imageBase64 && !isRendering && (
              <AltTextConfirm
                key={altKey}
                imageBase64={imageBase64}
                // The slide's texts sit in untyped page state; the model reads them
                // from the image instead.
                texts={[]}
                initial={confirmedAlt}
                onConfirm={(text) =>
                  void persistAltText(active.variantId, altVersion, selectedIndex, text)
                }
              />
            )}
          </>
        )}
      </PanelStage>
      {presenting && (
        <SlideshowOverlay
          slideCount={slideCount}
          renderSlide={renderSlide}
          startIndex={selectedIndex}
          returnFocusTo={() =>
            asideRef.current?.querySelector<HTMLElement>(
              '[aria-label="Abspielen"], [aria-label="Mehr"]'
            ) ?? null
          }
          onClose={() => setPresenting(false)}
        />
      )}
    </aside>
  );
}

function SlideFilmstrip({
  slideCount,
  selectedIndex,
  onSelect,
  thumbnail,
}: {
  slideCount: number;
  selectedIndex: number;
  onSelect: (index: number) => void;
  thumbnail: (index: number) => string | null;
}) {
  return (
    // A button group, not tabs: no tabpanel exists to link to, and plain
    // buttons already give Tab/Enter/Space without a roving tabindex.
    <div role="group" aria-label="Folien" className="flex gap-2 overflow-x-auto p-1">
      {Array.from({ length: slideCount }, (_, i) => {
        const src = thumbnail(i);
        const selected = i === selectedIndex;
        return (
          <button
            key={i}
            type="button"
            aria-current={selected ? 'true' : undefined}
            aria-label={`Folie ${i + 1}`}
            onClick={() => onSelect(i)}
            className={`flex h-[60px] w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-background text-xs font-medium text-foreground-muted ${
              selected ? 'ring-2 ring-primary ring-offset-2' : 'hover:bg-primary/10'
            }`}
          >
            {src ? (
              <img src={src} alt="" className="size-full object-cover" />
            ) : (
              <span aria-hidden="true">{i + 1}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
