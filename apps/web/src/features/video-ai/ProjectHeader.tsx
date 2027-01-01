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

/** Without a slug there is no cut yet: the steps say where one is, but lead nowhere. */
export function ProjectSteps({ slug, current }: { slug: string | null; current: ProjectStep }) {
  if (slug === null) {
    return (
      <ol aria-label="Schritte" className={pillTrack}>
        {STEPS.map(({ step, label }) => (
          <li
            key={step}
            aria-current={step === current ? 'step' : undefined}
            className={`${pill} cursor-default`}
          >
            {label}
          </li>
        ))}
      </ol>
    );
  }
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

function HeaderRow({
  back,
  title,
  steps,
  compact,
  actions,
}: {
  back: ReactNode;
  title: ReactNode;
  steps: ReactNode;
  compact: boolean;
  actions?: ReactNode;
}) {
  if (compact) {
    return (
      <header className="flex flex-none items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5">
        {back}
        {title}
        {actions}
      </header>
    );
  }
  return (
    <header className="flex h-17 flex-none items-center gap-3 pr-5 pl-1">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {back}
        {title}
      </div>
      {steps}
      <div className="flex flex-1 items-center justify-end gap-0.5">{actions}</div>
    </header>
  );
}

/** For a cut that does not exist yet. */
export function ScreenHeader({
  title,
  current,
  compact,
  onBack,
}: {
  title: string;
  current: ProjectStep;
  compact: boolean;
  onBack: () => void;
}) {
  return (
    <HeaderRow
      compact={compact}
      back={
        <button type="button" aria-label="Zurück" className={iconButton} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      }
      title={
        <h1
          className={
            compact
              ? 'm-0 min-w-0 flex-1 truncate pr-11 text-center text-[17px] font-semibold'
              : 'm-0 min-w-0 truncate text-[19px] font-semibold'
          }
        >
          {title}
        </h1>
      }
      steps={<ProjectSteps slug={null} current={current} />}
    />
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
  return (
    <HeaderRow
      compact={compact}
      back={
        <Link
          to={parent ? stepPath(parent, 'schnitt') : '/studio/ki-schnitt'}
          aria-label={parent ? 'Zu den Vorschlägen' : 'Alle Schnitte'}
          className={iconButton}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
      }
      title={<ProjectTitle key={project.id} project={project} compact={compact} />}
      steps={
        <ProjectSteps
          slug={project.version === null ? null : project.slugSuffix}
          current={current}
        />
      }
      actions={actions}
    />
  );
}
