/**
 * The result of a KI-Schnitt in mode `highlights`: the scored clip proposals
 * of one long video as a 9:16 card grid, best first. "Schneiden" turns a
 * proposal into a normal KI-Schnitt project (its card then links there);
 * "Verwerfen" hides the card for good (stored on the proposal); the hidden
 * ones can be shown again and taken back.
 *
 * The cover is a still frame from the proposal's range, served by the API
 * (`…/highlights/:id/still`); the Film icon on grey stays as the fallback while
 * it loads or if it fails. The time range is shown once, under it.
 */
import { type VideoAiHighlight, type VideoAiProjectDto } from '@gruenerator/contracts';
import { Badge, Button } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Film, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { cutHighlight, dismissHighlight, projectQueryKey, projectsQueryKey } from './videoAiApi';

import { resolveApiAssetUrl } from '@/utils/platform';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
const stillUrl = (projectId: string, highlightId: string) =>
  resolveApiAssetUrl(`${baseURL}/video-ai/projects/${projectId}/highlights/${highlightId}/still`);

const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const highlightRange = (h: Pick<VideoAiHighlight, 'start' | 'end'>) =>
  `[${mmss(h.start)}–${mmss(h.end)}]`;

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
  const range = highlightRange(highlight);
  const [stillFailed, setStillFailed] = useState(false);
  return (
    <li className="flex flex-col gap-xs">
      <div
        className="relative flex aspect-[9/16] flex-col items-center justify-center gap-xs overflow-hidden rounded-xl bg-grey-100 text-grey-500 dark:bg-grey-800 dark:text-grey-400"
        aria-hidden
      >
        {stillFailed ? (
          <Film className="size-8" />
        ) : (
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
          <img
            src={stillUrl(projectId, highlight.id)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
            onError={() => setStillFailed(true)}
          />
        )}
      </div>
      <div className="flex items-baseline gap-xs">
        <span
          className="text-3xl font-bold tabular-nums text-foreground-heading"
          aria-label={`Bewertung ${Math.round(highlight.score * 100)} von 100`}
        >
          {Math.round(highlight.score * 100)}
        </span>
        <span className="text-sm text-grey-500" aria-hidden>
          /100
        </span>
        <span className="ml-auto text-xs tabular-nums text-grey-500">
          <span className="sr-only">Zeitbereich im Video: </span>
          {range}
        </span>
      </div>
      <h3 className="text-base font-semibold leading-snug text-foreground-heading">
        {highlight.titel}
      </h3>
      {highlight.grund && <p className="text-sm text-grey-500">{highlight.grund}</p>}
      {highlight.source === 'ohne-ki' && <Badge variant="secondary">ohne KI gewählt</Badge>}
      <div className="mt-auto flex flex-wrap gap-xs pt-xs">
        {highlight.childProjectId ? (
          <Button asChild size="sm">
            <Link to={`/studio/ki-schnitt/${highlight.childProjectId}`}>Zum Clip</Link>
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              onClick={onCut}
              disabled={busy}
              aria-label={`„${highlight.titel}“ schneiden`}
            >
              {cutting && <Loader2 className="mr-xs size-4 animate-spin" aria-hidden />}
              Schneiden
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={onToggleDismissed}
              disabled={busy}
              aria-label={`„${highlight.titel}“ ${dismissed ? 'zurückholen' : 'verwerfen'}`}
            >
              {dismissed ? 'Zurückholen' : 'Verwerfen'}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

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
      await queryClient.invalidateQueries({ queryKey: projectQueryKey(project.slugSuffix) });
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
      <div>
        <h2 id="ki-schnitt-highlights" className="text-lg font-semibold text-foreground-heading">
          Vorschläge für Clips ({shown.length})
        </h2>
        <p className="text-sm text-grey-500">
          Nach Bewertung sortiert. „Schneiden“ macht aus einem Vorschlag einen eigenen KI-Schnitt.
        </p>
      </div>
      {shown.length === 0 ? (
        <p role="status" className="text-grey-500">
          Keine Vorschläge übrig.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-md sm:grid-cols-3 lg:grid-cols-5">{shown.map(card)}</ul>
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
          {showDismissed && (
            <ul className="grid grid-cols-2 gap-md sm:grid-cols-3 lg:grid-cols-5">
              {hidden.map(card)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
