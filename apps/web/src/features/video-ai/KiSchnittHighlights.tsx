/**
 * The result of a KI-Schnitt in mode `highlights`: the scored clip proposals
 * of one long video as a 9:16 card grid, best first. "Schneiden" turns a
 * proposal into a normal KI-Schnitt project (its card then links there);
 * "Verwerfen" hides the card for good (stored on the proposal); the hidden
 * ones can be shown again and taken back.
 *
 * The cover is a still frame from the proposal's range (`…/still`); pointing
 * at or focusing a card plays the range muted on top of it (`…/preview`, a
 * redirect to the proxy stream, loaded only then). Verwerfen sits on the cover:
 * a ✕ on hover where there is a pointer, a "⋯" menu on touch screens.
 */
import { type VideoAiHighlight, type VideoAiProjectDto } from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Film, Loader2, MoreHorizontal, X } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { cutHighlight, dismissHighlight, projectQueryKey, projectsQueryKey } from './videoAiApi';

import { resolveApiAssetUrl } from '@/utils/platform';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
const highlightUrl = (projectId: string, highlightId: string, kind: 'still' | 'preview') =>
  resolveApiAssetUrl(`${baseURL}/video-ai/projects/${projectId}/highlights/${highlightId}/${kind}`);

/** Rounded to whole seconds first, so 119.6 s reads 2:00, not 1:60. */
const mss = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The 9:16 window of a wider proxy, as `object-position`, so the hover video
 * frames the same person as the still (cropped around `focusX` on the server).
 */
function objectPositionFor(video: HTMLVideoElement, focusX: number | null | undefined) {
  const { videoWidth: w, videoHeight: h } = video;
  const windowWidth = (h * 9) / 16;
  if (focusX === null || focusX === undefined || w <= windowWidth) return undefined;
  const left = Math.min(Math.max(focusX * w - windowWidth / 2, 0), w - windowWidth);
  return `${((left / (w - windowWidth)) * 100).toFixed(1)}% 50%`;
}

function HoverPreview({ src, highlight }: { src: string; highlight: VideoAiHighlight }) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState<string | undefined>(undefined);
  const style: CSSProperties | undefined = position ? { objectPosition: position } : undefined;
  return (
    <video
      src={src}
      muted
      autoPlay
      playsInline
      preload="auto"
      tabIndex={-1}
      style={style}
      className={`absolute inset-0 size-full object-cover transition-opacity duration-150 ${playing ? 'opacity-100' : 'opacity-0'}`}
      onLoadedMetadata={(e) => {
        setPosition(objectPositionFor(e.currentTarget, highlight.focusX));
        e.currentTarget.currentTime = highlight.start;
      }}
      onPlaying={() => setPlaying(true)}
      onTimeUpdate={(e) => {
        const v = e.currentTarget;
        if (v.currentTime >= highlight.end) v.currentTime = highlight.start;
      }}
    />
  );
}

function HighlightCard({
  projectId,
  highlight,
  cutting,
  busy,
  dismissed,
  onCut,
  onToggleDismissed,
}: {
  projectId: string;
  highlight: VideoAiHighlight;
  cutting: boolean;
  busy: boolean;
  dismissed: boolean;
  onCut: () => void;
  onToggleDismissed: () => void;
}) {
  const [stillFailed, setStillFailed] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const score = Math.round(highlight.score * 100);
  const length = mss(highlight.end - highlight.start);
  const cut = highlight.childProjectId !== null;
  const startPreview = () => {
    if (!prefersReducedMotion()) setPreviewing(true);
  };
  const dismissLabel = `„${highlight.titel}“ verwerfen`;
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- focus bubbling up from the card's own links and buttons starts the preview; the li itself takes no input
    <li
      className="group flex flex-col gap-xs"
      onFocus={startPreview}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPreviewing(false);
      }}
    >
      <div
        className="relative aspect-[9/16] overflow-hidden rounded-xl bg-grey-100 text-grey-500 dark:bg-grey-800 dark:text-grey-400"
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') startPreview();
        }}
        onPointerLeave={() => setPreviewing(false)}
      >
        <div aria-hidden className="absolute inset-0 flex items-center justify-center">
          {stillFailed ? (
            <Film className="size-8" />
          ) : (
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
            <img
              src={highlightUrl(projectId, highlight.id, 'still')}
              alt=""
              loading="lazy"
              className="size-full object-cover"
              onError={() => setStillFailed(true)}
            />
          )}
          {previewing && (
            <HoverPreview
              src={highlightUrl(projectId, highlight.id, 'preview')}
              highlight={highlight}
            />
          )}
          {cut && (
            <span className="absolute left-xs top-xs rounded-full bg-white/90 px-xs py-0.5 text-xs font-medium text-grey-800">
              Geschnitten
            </span>
          )}
          <span className="absolute bottom-xs right-xs rounded bg-black/60 px-1 py-0.5 text-xs tabular-nums text-white">
            {length}
          </span>
        </div>
        {!cut && !dismissed && (
          <>
            <button
              type="button"
              onClick={onToggleDismissed}
              disabled={busy}
              aria-label={dismissLabel}
              className="absolute right-xs top-xs hidden size-8 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:inline-flex"
            >
              <X className="size-4" aria-hidden />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Mehr zu „${highlight.titel}“`}
                  className="absolute right-xs top-xs inline-flex size-8 items-center justify-center rounded-full bg-black/60 text-white [@media(hover:hover)]:hidden"
                >
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={busy} onSelect={onToggleDismissed}>
                  Verwerfen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
      <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground-heading">
        {highlight.titel}
      </h3>
      <div className="mt-auto flex items-center gap-xs text-sm">
        <span
          className="tabular-nums text-grey-500"
          aria-label={`Bewertung ${score} von 100, Länge ${length}`}
        >
          {score}
        </span>
        {highlight.source === 'ohne-ki' && <span className="text-xs text-grey-500">ohne KI</span>}
        <span className="ml-auto flex items-center gap-xs">
          {cut ? (
            <Link
              to={`/studio/ki-schnitt/${highlight.childProjectId}`}
              className="font-medium text-primary-600 underline-offset-2 hover:underline dark:text-primary-400"
            >
              Zum Clip →
            </Link>
          ) : (
            <>
              {dismissed && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onToggleDismissed}
                  disabled={busy}
                  aria-label={`„${highlight.titel}“ zurückholen`}
                >
                  Zurückholen
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="text-primary-600 dark:text-primary-400"
                onClick={onCut}
                disabled={busy}
                aria-label={`„${highlight.titel}“ schneiden`}
              >
                {cutting && <Loader2 className="mr-xs size-4 animate-spin" aria-hidden />}
                Schneiden
              </Button>
            </>
          )}
        </span>
      </div>
    </li>
  );
}

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-md gap-y-lg';

export default function KiSchnittHighlights({ project }: { project: VideoAiProjectDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Optimistic until the project query refetches: id → dismissed.
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [showDismissed, setShowDismissed] = useState(false);

  const cut = useMutation({
    mutationFn: (highlightId: string) => cutHighlight(project.id, highlightId),
    onSuccess: ({ slugSuffix }) => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      // This page's own project, so the card shows "Zum Clip" when the person comes back.
      void queryClient.invalidateQueries({ queryKey: projectQueryKey(project.slugSuffix) });
      void navigate(`/studio/ki-schnitt/${slugSuffix}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const setLocal = (id: string, value: boolean | null) =>
    setPending((map) => {
      const next = new Map(map);
      if (value === null) next.delete(id);
      else next.set(id, value);
      return next;
    });

  const dismiss = useMutation({
    mutationFn: ({ id, dismissed }: { id: string; dismissed: boolean }) =>
      dismissHighlight(project.id, id, dismissed),
    onMutate: ({ id, dismissed }) => setLocal(id, dismissed),
    onSuccess: async (_, { id, dismissed }) => {
      // The whole prefix: this page may be open under the project's uuid instead of its suffix.
      await queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      setLocal(id, null);
      if (dismissed) {
        toast.success('Vorschlag verworfen', {
          action: { label: 'Rückgängig', onClick: () => dismiss.mutate({ id, dismissed: false }) },
        });
      }
    },
    onError: (e, { id }) => {
      setLocal(id, null);
      toast.error(e.message);
    },
  });

  const isDismissed = (h: VideoAiHighlight) => pending.get(h.id) ?? h.dismissed;
  const sorted = [...(project.highlights ?? [])].sort((a, b) => b.score - a.score);
  const shown = sorted.filter((h) => !isDismissed(h));
  const hidden = sorted.filter(isDismissed);

  const card = (h: VideoAiHighlight) => (
    <HighlightCard
      key={h.id}
      projectId={project.id}
      highlight={h}
      cutting={cut.isPending && cut.variables === h.id}
      busy={cut.isPending}
      dismissed={isDismissed(h)}
      onCut={() => cut.mutate(h.id)}
      onToggleDismissed={() => dismiss.mutate({ id: h.id, dismissed: !isDismissed(h) })}
    />
  );

  return (
    <section aria-labelledby="ki-schnitt-highlights" className="mt-lg space-y-md">
      <h2 id="ki-schnitt-highlights" className="text-lg font-semibold text-foreground-heading">
        {shown.length === 1 ? '1 Vorschlag' : `${shown.length} Vorschläge`}
      </h2>
      {shown.length === 0 ? (
        <p role="status" className="text-grey-500">
          Keine Vorschläge übrig.
        </p>
      ) : (
        <ul className={GRID}>{shown.map(card)}</ul>
      )}
      {hidden.length > 0 && (
        <div className="space-y-md">
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showDismissed}
            onClick={() => setShowDismissed((v) => !v)}
          >
            {showDismissed ? 'Verworfene ausblenden' : `Verworfene zeigen (${hidden.length})`}
          </Button>
          {showDismissed && <ul className={GRID}>{hidden.map(card)}</ul>}
        </div>
      )}
    </section>
  );
}
