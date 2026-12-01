'use client';

import { SOCIAL_PLATFORM_INFO } from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { ChevronLeft, ChevronRight, ExternalLink, History, Loader2 } from 'lucide-react';
import { useMemo } from 'react';

import { useSharepicArtifact } from '../hooks/useSharepicArtifact';
import { useSliderDeckArtifact } from '../hooks/useSliderDeckArtifact';
import { useSharepicLiveStore, type ActiveSharepic } from '../stores/sharepicLiveStore';
import { useSocialPostLiveStore } from '../stores/socialPostLiveStore';

import { ArtifactPanelHeader } from './artifact-panel/ArtifactPanelHeader';
import { CopyTextButton } from './message-parts/CopyTextButton';

import type { SharepicVariant } from '../hooks/useChatGraphStream';
import type { SocialPostPayload } from '@gruenerator/contracts';
import type { ReactNode } from 'react';

/**
 * Docked right-rail artifact view of the sharepic the user marked "active for
 * chat editing". While the inline card scrolls away during an iterative edit
 * session, this panel keeps the artifact pinned — the chat becomes the command
 * line. Renders nothing while no variant is active; hosts decide where (and at
 * which breakpoint) to dock it.
 */
export function SharepicArtifactPanel({ className }: { className?: string }) {
  const active = useSharepicLiveStore((s) => s.activeVariant);
  const activePost = useSocialPostLiveStore((s) => s.activePost);
  if (!active && !activePost) return null;

  // Combined-post mode (EXPERIMENTAL): the post text docks above the sharepic
  // preview; without an active variant, a text-only panel renders instead.
  const postSection = activePost ? (
    <PanelPostSection key={activePost.postId} seed={activePost.post} />
  ) : null;
  if (!active) {
    if (!activePost) return null;
    return (
      <PostOnlyPanel className={className} post={activePost.post}>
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
        postSection={postSection}
      />
    );
  }
  return (
    <PanelInner
      key={active.variantId}
      active={active}
      className={className}
      postSection={postSection}
    />
  );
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
function PanelPostSection({ seed }: { seed: SocialPostPayload }) {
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
          <CopyTextButton
            text={live.text}
            ariaLabel="Post-Text kopieren"
            className="rounded p-1 text-foreground-muted hover:bg-primary/10 hover:text-foreground"
          />
        </div>
      </div>
      <div className="max-h-48 overflow-y-auto whitespace-pre-wrap px-2.5 py-2 text-xs text-foreground">
        {live.text}
      </div>
    </div>
  );
}

function PostOnlyHeader({ seed }: { seed: SocialPostPayload }) {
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
          className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
        />
      }
      onClose={closePanel}
    />
  );
}

/** Panel shell for a post without an active sharepic variant. */
function PostOnlyPanel({
  className,
  post,
  children,
}: {
  className?: string;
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
      <PostOnlyHeader seed={post} />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">{children}</div>
    </aside>
  );
}

function PanelInner({
  active,
  className,
  postSection,
}: {
  active: ActiveSharepic;
  className?: string;
  postSection?: ReactNode | null;
}) {
  const variant = useMemo<SharepicVariant>(
    () => ({
      id: active.variantId,
      canvasType: active.canvasType,
      initialProps: active.initialProps,
      ...(active.label ? { label: active.label } : {}),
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
  } = useSharepicArtifact(variant);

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
        title={label}
        subtitle="Sharepic"
        primaryAction={
          <Button variant="brand" size="brand-sm" onClick={() => void download()}>
            Herunterladen
          </Button>
        }
        actions={
          <Button variant="ghost" size="sm" onClick={openInStudio}>
            <ExternalLink className="size-4" aria-hidden="true" />
            Im Studio öffnen
          </Button>
        }
        onClose={closePanel}
      />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {postSection}
        {renderError ? (
          <div className="rounded-lg border border-border p-4 text-sm text-foreground-muted">
            Sharepic-Vorschau konnte nicht gerendert werden.
            <button onClick={openInStudio} className="ml-2 text-primary hover:underline">
              Im Editor öffnen
            </button>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-lg border border-border bg-background">
            {isRendering && !imageBase64 && (
              <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-foreground-muted" />
                  <span className="text-xs text-foreground-muted">Rendere {label}...</span>
                </div>
              </div>
            )}
            {imageBase64 && (
              <img
                src={imageBase64}
                alt={`${label}-Sharepic`}
                className={
                  isRendering
                    ? 'mx-auto w-full opacity-50 transition-opacity'
                    : 'mx-auto w-full opacity-100 transition-opacity'
                }
              />
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {showStepper ? (
            <span className="inline-flex items-center gap-0.5 text-xs text-foreground-muted">
              <button
                onClick={() => void stepToVersion(-1)}
                className="rounded p-0.5 hover:bg-primary/10 hover:text-foreground"
                aria-label="Vorherige Version anzeigen"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              v{viewVersion ?? headVersion}/{headVersion}
              <button
                onClick={() => void stepToVersion(1)}
                className="rounded p-0.5 hover:bg-primary/10 hover:text-foreground"
                aria-label="Nächste Version anzeigen"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <span />
          )}
          {viewVersion != null && (
            <button
              onClick={() => void restoreViewVersion()}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-primary hover:bg-primary/10"
              aria-label={`Version ${viewVersion} wiederherstellen`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Wiederherstellen</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function DeckPanelInner({
  active,
  className,
  postSection,
}: {
  active: ActiveSharepic;
  className?: string;
  postSection?: ReactNode | null;
}) {
  const variant = useMemo<SharepicVariant>(
    () => ({
      id: active.variantId,
      canvasType: active.canvasType,
      initialProps: active.initialProps,
      ...(active.pages ? { pages: active.pages } : {}),
      ...(active.label ? { label: active.label } : {}),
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
    selectedIndex,
    selectSlide,
    headVersion,
    viewVersion,
    showStepper,
    canDownloadZip,
    stepToVersion,
    restoreViewVersion,
    downloadZip,
    openInStudio,
  } = useSliderDeckArtifact(variant);

  return (
    <aside
      className={
        className ??
        'flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-border bg-background-alt'
      }
      aria-label="Aktives Karussell"
    >
      <ArtifactPanelHeader
        kind="karussell"
        title={active.label ?? 'Karussell'}
        subtitle={`Karussell · ${slideCount} Folien`}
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
        actions={
          <Button variant="ghost" size="sm" onClick={openInStudio}>
            <ExternalLink className="size-4" aria-hidden="true" />
            Im Studio öffnen
          </Button>
        }
        onClose={closePanel}
      />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {postSection}
        {renderError ? (
          <div className="rounded-lg border border-border p-4 text-sm text-foreground-muted">
            Karussell-Vorschau konnte nicht gerendert werden.
            <button onClick={openInStudio} className="ml-2 text-primary hover:underline">
              Im Editor öffnen
            </button>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-lg border border-border bg-background">
            {isRendering && !imageBase64 && (
              <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-foreground-muted" />
                  <span className="text-xs text-foreground-muted">Rendere Karussell...</span>
                </div>
              </div>
            )}
            {imageBase64 && (
              <img
                src={imageBase64}
                alt={imageAltText}
                className={
                  isRendering
                    ? 'mx-auto w-full opacity-50 transition-opacity'
                    : 'mx-auto w-full opacity-100 transition-opacity'
                }
              />
            )}
            {imageBase64 && slideCount > 1 && (
              <span className="absolute bottom-2 right-2 rounded-full bg-black/50 px-2 py-0.5 text-xs font-medium text-white">
                {selectedIndex + 1}/{slideCount}
              </span>
            )}
          </div>
        )}

        {slideCount > 1 && (
          <div className="flex items-center justify-center gap-1">
            <button
              onClick={() => selectSlide(selectedIndex - 1)}
              disabled={selectedIndex === 0}
              className="rounded p-1 text-foreground-muted hover:bg-primary/10 hover:text-foreground disabled:opacity-30"
              aria-label="Vorherige Folie"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {Array.from({ length: slideCount }, (_, i) => (
              <button
                key={i}
                onClick={() => selectSlide(i)}
                className={
                  i === selectedIndex
                    ? 'h-6 min-w-6 rounded bg-primary px-1 text-xs font-medium text-white'
                    : 'h-6 min-w-6 rounded px-1 text-xs font-medium text-foreground-muted hover:bg-primary/10 hover:text-foreground'
                }
                aria-label={`Folie ${i + 1} anzeigen`}
                aria-current={i === selectedIndex}
              >
                {i + 1}
              </button>
            ))}
            <button
              onClick={() => selectSlide(selectedIndex + 1)}
              disabled={selectedIndex >= slideCount - 1}
              className="rounded p-1 text-foreground-muted hover:bg-primary/10 hover:text-foreground disabled:opacity-30"
              aria-label="Nächste Folie"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {showStepper ? (
            <span className="inline-flex items-center gap-0.5 text-xs text-foreground-muted">
              <button
                onClick={() => void stepToVersion(-1)}
                className="rounded p-0.5 hover:bg-primary/10 hover:text-foreground"
                aria-label="Vorherige Version anzeigen"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              v{viewVersion ?? headVersion}/{headVersion}
              <button
                onClick={() => void stepToVersion(1)}
                className="rounded p-0.5 hover:bg-primary/10 hover:text-foreground"
                aria-label="Nächste Version anzeigen"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <span />
          )}
          {viewVersion != null && (
            <button
              onClick={() => void restoreViewVersion()}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-primary hover:bg-primary/10"
              aria-label={`Version ${viewVersion} wiederherstellen`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Wiederherstellen</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
