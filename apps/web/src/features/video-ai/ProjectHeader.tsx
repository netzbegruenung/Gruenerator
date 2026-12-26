/** The top row of every screen of a KI-Schnitt: back, title, the three steps, what comes next. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { ArrowLeft } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { iconButton, pill, pillTrack } from './cut/styles';
import { ProjectTitle } from './ProjectTitle';

export type ProjectStep = 'material' | 'schnitt' | 'teilen';

const STEPS = [
  { step: 'material', label: 'Material' },
  { step: 'schnitt', label: 'Schnitt' },
  { step: 'teilen', label: 'Teilen' },
] as const satisfies readonly { step: ProjectStep; label: string }[];

export const stepPath = (slug: string, step: ProjectStep) =>
  `/studio/ki-schnitt/${slug}${step === 'schnitt' ? '' : `/${step}`}`;

export function ProjectSteps({ slug, current }: { slug: string; current: ProjectStep }) {
  return (
    <nav aria-label="Schritte" className={pillTrack}>
      {STEPS.map(({ step, label }) => (
        <Link
          key={step}
          to={stepPath(slug, step)}
          aria-current={step === current ? 'step' : undefined}
          className={pill}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function ProjectHeader({
  project,
  current,
  compact,
  actions,
}: {
  project: VideoAiProjectDto;
  current: ProjectStep;
  compact: boolean;
  actions?: ReactNode;
}) {
  const parent = project.parentProjectId;
  const back = (
    <Link
      to={parent ? stepPath(parent, 'schnitt') : '/studio/ki-schnitt'}
      aria-label={parent ? 'Zu den Vorschlägen' : 'Alle Schnitte'}
      className={iconButton}
    >
      <ArrowLeft className="size-5" aria-hidden />
    </Link>
  );
  if (compact) {
    return (
      <header className="flex flex-none items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5">
        {back}
        <ProjectTitle key={project.id} project={project} compact />
        {actions}
      </header>
    );
  }
  return (
    <header className="flex h-17 flex-none items-center gap-3 pr-5 pl-1">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {back}
        <ProjectTitle key={project.id} project={project} />
      </div>
      {project.version !== null && <ProjectSteps slug={project.slugSuffix} current={current} />}
      <div className="flex flex-1 items-center justify-end gap-0.5">{actions}</div>
    </header>
  );
}
