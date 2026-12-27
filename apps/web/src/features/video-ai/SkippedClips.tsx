/** The files that are not in the reel because they could not be used, each with its reason. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';

export function SkippedClips({
  project,
  note = '',
  className,
}: {
  project: VideoAiProjectDto;
  /** Said after the reason. */
  note?: string;
  className?: string;
}) {
  return (project.skippedClips ?? []).map(({ clipId, reason }) => (
    <p
      key={clipId}
      className={cn('rounded-[18px] bg-hover-alt px-5 py-[18px] text-[17px]', className)}
    >
      <strong className="break-words">
        {project.inputs.find((i) => i.id === clipId)?.title ?? 'Eine Datei'}
      </strong>{' '}
      ist nicht dabei. {reason} {note}
    </p>
  ));
}
