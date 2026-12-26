/** A cut that failed or was stopped: the files are still there, so it can go again. */
import {
  type VideoAiProjectDto,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';
import { Button, cn } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ClipStill } from './ClipStill';
import { primaryButton, secondaryButton } from './cut/styles';
import { type ChangeMaterialState } from './KiSchnittNewPage';
import { treesText } from './material/MaterialScreen';

export function EndedScreen({
  project,
  onRetry,
  retrying,
  onRemove,
  removing,
}: {
  project: VideoAiProjectDto;
  onRetry: () => void;
  retrying: boolean;
  onRemove: () => void;
  removing: boolean;
}) {
  const failed = project.status === 'failed';
  const seen = project.analysedClipIds ?? [];
  const seconds = project.inputs.reduce((sum, i) => sum + (i.durationSeconds ?? 0), 0);
  const price = treesText(
    project.brief.mode === 'highlights'
      ? videoAiHighlightTreeUnits(seconds)
      : videoAiTreeUnits(seconds)
  );
  // A clip of a long video, or a second reel of one upload, was priced differently.
  const priced = seconds > 0 && !project.parentProjectId && (project.themes?.length ?? 0) === 0;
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
      <h2 className="m-0 text-[34px] leading-tight font-semibold">
        {failed ? 'Das hat nicht geklappt' : 'Abgebrochen'}
      </h2>
      <p className="max-w-[500px] text-lg">
        {failed && project.error ? `${project.error} ` : ''}
        Deine Videos sind noch da
        {failed && !paid ? `, ${priced ? `die ${price}` : 'die Bäume'} hast du zurück.` : '.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button className={primaryButton} onClick={onRetry} disabled={retrying}>
          {retrying && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
          Nochmal versuchen
        </Button>
        {!project.parentProjectId && (
          <Link to="/studio/ki-schnitt" state={change} className={secondaryButton}>
            Material ändern
          </Link>
        )}
        <button type="button" className={secondaryButton} onClick={onRemove} disabled={removing}>
          In den Papierkorb
        </button>
      </div>
      {paid ? (
        <p className="text-[15px] text-muted-foreground">Kostet nichts.</p>
      ) : (
        !failed &&
        priced && <p className="text-[15px] text-muted-foreground">Kostet noch einmal {price}.</p>
      )}
    </div>
  );
}
