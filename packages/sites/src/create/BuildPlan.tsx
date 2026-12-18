import { type SiteContentDraft, type SiteGenerationStep } from '@gruenerator/contracts';
import { FiCheck } from 'react-icons/fi';

/** The parts of the page in the order the model writes them. */
const PARTS = [
  { label: 'Aufmacher', written: (d: SiteContentDraft) => Boolean(d.hero?.heading?.trim()) },
  { label: 'Über mich', written: (d: SiteContentDraft) => Boolean(d.about) },
  { label: 'Themen', written: (d: SiteContentDraft) => Boolean(d.themes?.length) },
  { label: 'Mitmachen', written: (d: SiteContentDraft) => Boolean(d.actions?.length) },
  { label: 'Kontakt', written: (d: SiteContentDraft) => Boolean(d.contact) },
] as const;

export type PartState = 'waiting' | 'active' | 'done';

/**
 * How far the page has come, part by part. The part after the last one the draft carries is
 * being written; once the images step runs, all text is done. `finished`: the page is complete.
 */
export function buildPlan(s: {
  draft: SiteContentDraft | null;
  current: SiteGenerationStep | null;
  finished: boolean;
}): { label: string; state: PartState }[] {
  const labels = [...PARTS.map((p) => p.label), 'Bilder'];
  let reached = 0;
  if (s.current === 'images') reached = PARTS.length;
  else if (s.draft) {
    const draft = s.draft;
    PARTS.forEach((part, i) => {
      if (part.written(draft)) reached = Math.min(i + 1, PARTS.length - 1);
    });
  }
  return labels.map((label, i) => ({
    label,
    state: s.finished || i < reached ? 'done' : i === reached ? 'active' : 'waiting',
  }));
}

/** The plan as a list: a ring turns at the part in progress, a check marks each finished one. */
export function BuildPlan({ parts }: { parts: { label: string; state: PartState }[] }) {
  return (
    <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0" aria-label="Bauplan">
      {parts.map((part) => (
        <li
          key={part.label}
          className="site-create__part flex items-center gap-2 py-1 text-sm"
          data-state={part.state}
        >
          <span className="site-create__mark" aria-hidden="true">
            {part.state === 'done' && <FiCheck className="size-3.5" />}
          </span>
          <span>{part.label}</span>
          <span className="sr-only">
            {part.state === 'done' ? 'fertig' : part.state === 'active' ? 'in Arbeit' : 'wartet'}
          </span>
        </li>
      ))}
    </ol>
  );
}
