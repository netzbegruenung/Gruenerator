/** The correction rounds as a conversation; every change can be taken back on its own. */
import {
  type VideoAiChange,
  type VideoAiProjectDto,
  type VideoAiRound,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { Check } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { formatTime } from '../format';

import { countWord, reelSeconds, usedClips, type SceneView } from './sceneView';
import { accentButton } from './styles';

export function ChangeList({
  changes,
  onChange,
}: {
  changes: readonly VideoAiChange[];
  onChange: (change: { id: string; active: boolean }) => void;
}) {
  return (
    <ul className="flex flex-col">
      {changes.map(({ id, label, active }) => (
        <li key={id} className="flex min-h-10 items-center gap-3 text-[17px]">
          <Check
            aria-hidden
            className={cn(
              'size-5 shrink-0 text-primary-600 dark:text-primary-200',
              !active && 'invisible'
            )}
          />
          {active ? (
            <span className="min-w-0 flex-1">{label}</span>
          ) : (
            <del className="min-w-0 flex-1 text-muted-foreground">{label}</del>
          )}
          <button
            type="button"
            className={cn(accentButton, 'min-h-10')}
            onClick={() => onChange({ id, active: !active })}
          >
            {active ? 'Zurück' : 'Wieder an'}
            <span className="sr-only">: {label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function firstMessage(project: VideoAiProjectDto, scenes: readonly SceneView[]): string {
  const live = scenes.filter((s) => !s.out).length;
  const clips = usedClips(project);
  const videos = clips === 1 ? 'einem Video' : `${countWord(clips)} Videos`;
  const length = formatTime(reelSeconds(scenes));
  return live === 1
    ? `Dein Reel ist fertig: ${length} lang, aus ${videos}.`
    : `Dein Reel ist fertig: ${length} lang, ${countWord(live)} Szenen aus ${videos}.`;
}

/** A round the page knows but the project does not store: it runs, failed or changed nothing. */
export interface LooseRound {
  /** How many stored rounds came before it. */
  after: number;
  sceneId: string | null;
  feedback: string;
  /** Null while it runs. */
  reply: string | null;
}

export function Conversation({
  project,
  scenes,
  loose,
  onChange,
}: {
  project: VideoAiProjectDto;
  scenes: readonly SceneView[];
  loose: readonly LooseRound[];
  onChange: (change: { id: string; active: boolean }) => void;
}) {
  const stored: readonly VideoAiRound[] = project.conversation ?? [];
  const end = useRef<HTMLDivElement>(null);
  const count = stored.length + loose.length;
  const last = loose.at(-1)?.reply;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'nearest' });
  }, [count, last]);

  const sceneName = (id: string | null) => scenes.find((s) => s.id === id)?.name ?? null;
  const looseAfter = (n: number) => loose.filter((r) => Math.min(r.after, stored.length) === n);
  const own = (feedback: string, sceneId: string | null) => (
    <div className="flex max-w-[86%] flex-col items-end gap-1 self-end">
      {sceneName(sceneId) && (
        <span className="text-sm text-muted-foreground">{sceneName(sceneId)}</span>
      )}
      <p className="rounded-[20px_20px_6px_20px] bg-primary-100 px-[18px] py-3 text-[17px] whitespace-pre-wrap [overflow-wrap:anywhere] dark:bg-primary-700">
        <span className="sr-only">Du: </span>
        {feedback}
      </p>
    </div>
  );
  const renderLoose = (n: number) =>
    looseAfter(n).map((r, i) => (
      <div key={`${n}-${i}`} className="flex flex-col gap-5">
        {own(r.feedback, r.sceneId)}
        <p className="text-[17px]">
          {r.reply ?? <span className="text-muted-foreground">Wird geändert …</span>}
        </p>
      </div>
    ));

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[17px]">{firstMessage(project, scenes)}</p>
      {project.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 text-[17px]">
          {project.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {project.rationale && <p className="text-[17px]">{project.rationale}</p>}
      {renderLoose(0)}
      {stored.map((round, i) => (
        <div key={round.version} className="flex flex-col gap-5">
          {own(round.feedback, round.sceneId)}
          <div className="flex flex-col gap-2">
            <p className="text-[17px]">{round.reply}</p>
            <ChangeList changes={round.changes} onChange={onChange} />
          </div>
          {renderLoose(i + 1)}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}
