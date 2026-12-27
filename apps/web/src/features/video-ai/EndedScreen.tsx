/** A cut that failed or was stopped: the files are still there, so it can go again. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { Button, cn } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { type RefObject } from 'react';
import { Link } from 'react-router-dom';

import { ClipStill } from './ClipStill';
import { primaryButton, secondaryButton } from './cut/styles';
import { type ChangeMaterialState } from './KiSchnittNewPage';
import { projectPrice } from './projectPrice';

export function EndedScreen({
  project,
  focusRef,
  onRetry,
  retrying,
  onRemove,
  removing,
}: {
  project: VideoAiProjectDto;
  focusRef: RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
  retrying: boolean;
  onRemove: () => void;
  removing: boolean;
}) {
  const failed = project.status === 'failed';
  // A reel of one topic shows its own clips, not those of the whole upload.
  const chosen = project.themes?.filter((t) => project.chosenThemeIds?.includes(t.id)) ?? [];
  const own = chosen.length > 0 ? new Set(chosen.flatMap((t) => t.clipIds)) : null;
  const seen = (project.analysedClipIds ?? []).filter((id) => own?.has(id) ?? true);
  const retryable = project.retryPointless !== true;
  const price = projectPrice(project);
  const paid = project.retryPaid === true;
  const change: ChangeMaterialState = { changeMaterialOf: project };
  return (
    <div
      role={failed ? 'alert' : 'status'}
      className="flex min-h-full flex-col items-center justify-center gap-7 px-6 pt-6 pb-16 text-center"
    >
      <div aria-hidden className="flex h-[170px] items-center gap-2 opacity-55">
        {[1, 0, 2].map((n) => (
          <ClipStill
            key={n}
            projectId={project.id}
            still={seen[n] ?? null}
            className={cn('rounded-[14px]', n === 0 ? 'h-[168px] w-[95px]' : 'h-24 w-[54px]')}
          />
        ))}
      </div>
      <h2
        ref={focusRef}
        tabIndex={-1}
        className="m-0 text-[34px] leading-tight font-semibold outline-none"
      >
        {failed ? 'Das hat nicht geklappt' : 'Abgebrochen'}
      </h2>
      <p className="max-w-[500px] text-lg">
        {failed && project.error ? `${project.error} ` : ''}
        Deine Videos sind noch da
        {failed && !paid ? `, ${price ?? 'die Bäume'} hast du zurück.` : '.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {retryable && (
          <Button className={primaryButton} onClick={onRetry} disabled={retrying}>
            {retrying && (
              <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
            )}
            Nochmal versuchen
          </Button>
        )}
        {!project.parentProjectId && (
          <Link to="/studio/ki-schnitt" state={change} className={secondaryButton}>
            Material ändern
          </Link>
        )}
        <button type="button" className={secondaryButton} onClick={onRemove} disabled={removing}>
          In den Papierkorb
        </button>
      </div>
      {!retryable ? null : paid ? (
        <p className="text-[15px] text-muted-foreground">Kostet nichts.</p>
      ) : (
        !failed &&
        price && <p className="text-[15px] text-muted-foreground">Kostet noch einmal {price}.</p>
      )}
    </div>
  );
}
