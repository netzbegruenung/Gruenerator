/**
 * What a clip cut from a highlights project shows of its long video:
 * "1 / 4 ‹ ›" steps through the proposals that were cut, best first, like the
 * grid (the arrow keys do the same unless the person is typing), and the
 * proposal's sub-ratings sit beside the cut.
 */
import { type VideoAiHighlightRating } from '@gruenerator/contracts';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { getProject, projectQueryKey } from './videoAiApi';

const clipPath = (id: string) => `/studio/ki-schnitt/${id}`;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const useParent = (parentId: string) =>
  useQuery({ queryKey: projectQueryKey(parentId), queryFn: () => getProject(parentId) }).data;

const RATING_LABELS = [
  ['einstieg', 'Einstieg'],
  ['aussage', 'Aussage'],
  ['verstaendlich', 'Verständlich'],
] as const;

const RATING_CLASS: Record<VideoAiHighlightRating, string> = {
  stark: 'text-foreground-heading',
  mittel: 'text-grey-600 dark:text-grey-300',
  schwach: 'text-grey-500',
};

/** "Einstieg stark · Aussage mittel · Verständlich stark"; nothing for old or fallback proposals. */
export function ClipRatings({ parentId, currentId }: { parentId: string; currentId: string }) {
  const parent = useParent(parentId);
  const ratings = parent?.highlights?.find((h) => h.childProjectId === currentId)?.bewertung;
  if (!ratings) return null;
  return (
    <dl aria-label="Einschätzung der KI" className="flex flex-wrap gap-x-sm text-sm text-grey-500">
      {RATING_LABELS.map(([key, label]) => (
        <div key={key} className="flex gap-1 not-first:before:content-['·']">
          <dt>{label}</dt>
          <dd className={RATING_CLASS[ratings[key]]}>{ratings[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ClipPager({ parentId, currentId }: { parentId: string; currentId: string }) {
  const navigate = useNavigate();
  const parent = useParent(parentId);
  const clips = [...(parent?.highlights ?? [])]
    .sort((a, b) => b.score - a.score)
    .flatMap((h) => (h.childProjectId ? [h.childProjectId] : []));
  const index = clips.indexOf(currentId);
  const prev = index > 0 ? clips[index - 1] : null;
  const next = index >= 0 && index < clips.length - 1 ? clips[index + 1] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      const to = e.key === 'ArrowLeft' ? prev : e.key === 'ArrowRight' ? next : null;
      if (to) void navigate(clipPath(to));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, navigate]);

  if (index < 0 || clips.length < 2) return null;
  const arrow = (to: string | null, label: string, Icon: typeof ChevronLeft) =>
    to ? (
      <Link
        to={clipPath(to)}
        aria-label={label}
        className="inline-flex size-8 items-center justify-center rounded-full hover:bg-grey-100 dark:hover:bg-grey-800"
      >
        <Icon className="size-4" aria-hidden />
      </Link>
    ) : (
      // contrast-ok: the greyed-out arrow at either end, aria-hidden; the count says where you are
      <span className="inline-flex size-8 items-center justify-center text-grey-300" aria-hidden>
        <Icon className="size-4" />
      </span>
    );
  return (
    <nav aria-label="Clips aus demselben Video" className="flex items-center gap-1 text-sm">
      <span className="tabular-nums text-grey-500">
        {index + 1} / {clips.length}
      </span>
      {arrow(prev, 'Vorheriger Clip', ChevronLeft)}
      {arrow(next, 'Nächster Clip', ChevronRight)}
    </nav>
  );
}
