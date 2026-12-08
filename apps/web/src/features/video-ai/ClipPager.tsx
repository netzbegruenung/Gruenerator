/**
 * "1 / 4 ‹ ›" on a clip cut from a highlights project: steps through the
 * proposals of the same long video that were cut, best first, like the grid.
 * The arrow keys do the same unless the person is typing.
 */
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { getProject, projectQueryKey } from './videoAiApi';

const clipPath = (id: string) => `/studio/ki-schnitt/${id}`;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function ClipPager({ parentId, currentId }: { parentId: string; currentId: string }) {
  const navigate = useNavigate();
  const { data: parent } = useQuery({
    queryKey: projectQueryKey(parentId),
    queryFn: () => getProject(parentId),
  });
  const clips = [...(parent?.highlights ?? [])]
    .sort((a, b) => b.score - a.score)
    .flatMap((h) => (h.childProjectId ? [h.childProjectId] : []));
  const index = clips.indexOf(currentId);
  const prev = index > 0 ? clips[index - 1] : null;
  const next = index >= 0 && index < clips.length - 1 ? clips[index + 1] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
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
