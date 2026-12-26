/** The files of the reel: what is in the cut, and what can still go in. */
import {
  type VideoAiOp,
  type VideoAiProjectDto,
  type VideoAiSentence,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { Image, Music, Plus, Video } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { isActive, stillUrl } from '../videoAiApi';

import { placesOf } from './sceneView';
import { accentButton, panelHeading } from './styles';

type Input = VideoAiProjectDto['inputs'][number];
const ASSET_SECONDS = 3;
const MAX_OPS = 20;

/** What putting a file in means. Free: nothing of it asks the model. */
function opsToAdd(project: VideoAiProjectDto, input: Input, atUnit: string): VideoAiOp[] {
  switch (input.role) {
    case 'footage': {
      // Of several takes of a sentence only the last one, as in the first cut.
      const own = (project.sentences ?? []).filter((s) => s.clipId === input.id);
      const repeated = (s: VideoAiSentence, i: number) =>
        own.slice(i + 1).some((later) => later.takes.includes(s.unitId));
      return own
        .filter((s, i) => !repeated(s, i))
        .slice(0, MAX_OPS)
        .map((s) => ({ kind: 'restore_unit', unitId: s.unitId }));
    }
    case 'broll':
      return [
        {
          kind: 'add_overlay',
          overlay: {
            kind: 'broll',
            clipId: input.id,
            sourceStart: 0,
            atUnit,
            durationSeconds: ASSET_SECONDS,
          },
        },
      ];
    case 'image':
      return [
        {
          kind: 'add_overlay',
          overlay: {
            kind: 'asset',
            assetId: input.id,
            layout: 'vollbild',
            atUnit,
            durationSeconds: ASSET_SECONDS,
          },
        },
      ];
    case 'audio':
      return [{ kind: 'set_music', music: { assetId: input.id, volume: 'leise' } }];
    case 'logo':
      return [{ kind: 'set_logo', mode: 'ende' }];
  }
}

function Thumb({ project, input }: { project: VideoAiProjectDto; input: Input }) {
  const [failed, setFailed] = useState(false);
  const isVideo = input.role === 'footage' || input.role === 'broll';
  // No picture before the clip was looked at: asking too early would keep the icon for good.
  const looked = project.analysedClipIds?.includes(input.id) ?? true;
  if (isVideo && looked && !failed) {
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
      <img
        src={stillUrl(project.id, input.id)}
        alt=""
        loading="lazy"
        className="h-20 w-[45px] shrink-0 rounded-lg object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  const Icon = isVideo ? Video : input.role === 'audio' ? Music : Image;
  return (
    <span className="flex h-20 w-[45px] shrink-0 items-center justify-center rounded-lg bg-hover-alt text-muted-foreground">
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

export function ClipsPanel({
  project,
  atUnit,
  apply,
  addMaterial,
}: {
  project: VideoAiProjectDto;
  /** The sentence that plays: pictures start there. */
  atUnit: string;
  apply: (ops: VideoAiOp[]) => void;
  addMaterial?: ReactNode;
}) {
  const places = (input: Input) =>
    input.role === 'logo'
      ? Number(project.edl?.overlays.some((o) => o.kind === 'logo') ?? false)
      : placesOf(project, input.id);
  const used = project.inputs.filter((i) => places(i) > 0);
  const unused = project.inputs.filter((i) => places(i) === 0);
  const row = (input: Input, note: string | null, action?: ReactNode) => (
    <li key={input.id} className="flex items-center gap-3.5 py-1.5">
      <Thumb project={project} input={input} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold">{input.title}</div>
        {note && <div className="text-sm text-muted-foreground">{note}</div>}
      </div>
      {action}
    </li>
  );
  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-1">
        <h2 className={cn('m-0', panelHeading)}>In diesem Reel</h2>
        <ul>
          {used.map((i) =>
            row(i, places(i) === 1 ? '1 Stelle im Schnitt' : `${places(i)} Stellen im Schnitt`)
          )}
        </ul>
      </section>
      {unused.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className={cn('m-0', panelHeading)}>Nicht verwendet</h2>
          <ul>
            {unused.map((i) => {
              const ops = opsToAdd(project, i, atUnit);
              const isVideo = i.role === 'footage' || i.role === 'broll';
              const skipped = project.skippedClips?.find((s) => s.clipId === i.id);
              const waiting =
                isActive(project.status) &&
                !skipped &&
                isVideo &&
                !project.analysedClipIds?.includes(i.id);
              const topic = project.themes?.find((t) => t.clipIds.includes(i.id))?.title ?? null;
              const usable = ops.length > 0 && !skipped && !waiting;
              return row(
                i,
                waiting
                  ? 'Wird angesehen …'
                  : (skipped?.reason ?? (ops.length === 0 ? 'Keine Sprache gefunden' : topic)),
                usable && (
                  <button type="button" className={accentButton} onClick={() => apply(ops)}>
                    <Plus className="size-4" aria-hidden />
                    Dazu
                    <span className="sr-only">: {i.title}</span>
                  </button>
                )
              );
            })}
          </ul>
        </section>
      )}
      {addMaterial}
    </div>
  );
}
