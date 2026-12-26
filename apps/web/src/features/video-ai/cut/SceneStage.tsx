/**
 * The scenes side by side: the active one large, the player itself, the others
 * narrow with a picture. Everything sits on one grid, so the player's frame can
 * move to another column without leaving its place in the DOM, which would
 * reload it.
 */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { cn, Switch } from '@gruenerator/ui';
import { Film, Pause, Pencil, Play } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { formatTime } from '../format';
import { type PreviewPlayer } from '../previewPlayer';
import { stillUrl } from '../videoAiApi';

import { isIn, type SceneView } from './sceneView';

const RATIO = { '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1, '16:9': 16 / 9 } as const;

function SceneStill({ projectId, scene }: { projectId: string; scene: SceneView }) {
  const [failed, setFailed] = useState(false);
  const sentence = scene.sentences.find(isIn) ?? scene.sentences[0];
  if (failed || !sentence) {
    return (
      // contrast-ok: decorative aria-hidden icon on a tile that is dark in both modes
      <span className="absolute inset-0 flex items-center justify-center bg-grey-700 text-grey-300">
        <Film className="size-7" aria-hidden />
      </span>
    );
  }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
    <img
      key={sentence.unitId}
      src={stillUrl(projectId, sentence.unitId)}
      alt=""
      loading="lazy"
      className="absolute inset-0 size-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}

/** What the apps lay over a reel: buttons on the right, name and text at the bottom. */
function AppOverlay() {
  return (
    <span aria-hidden className="[container-type:size] pointer-events-none absolute inset-0">
      <span className="absolute inset-x-0 bottom-0 h-1/5 bg-black/45" />
      <span className="absolute bottom-[5%] left-[5%] flex flex-col gap-[2.4cqw]">
        <span className="h-[3cqw] w-[30cqw] rounded-full bg-white/90" />
        <span className="h-[3cqw] w-[58cqw] rounded-full bg-white/70" />
      </span>
      <span className="absolute right-[4%] bottom-[5%] flex flex-col gap-[4cqw]">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="size-[9cqw] rounded-full bg-white/90" />
        ))}
      </span>
    </span>
  );
}

export function SceneStage({
  project,
  frame,
  player,
  scenes,
  active,
  total,
  open,
  compact,
  onJump,
  onOpen,
  tools,
}: {
  project: VideoAiProjectDto;
  frame: React.RefObject<HTMLIFrameElement | null>;
  player: PreviewPlayer;
  scenes: readonly SceneView[];
  active: SceneView | null;
  total: number;
  /** A scene is open: the large card is no button then. */
  open: boolean;
  compact: boolean;
  onJump: (scene: SceneView) => void;
  onOpen: (scene: SceneView) => void;
  /** History buttons beside the play button on phones. */
  tools?: ReactNode;
}) {
  const id = useId();
  const [appView, setAppView] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(0, active ? scenes.indexOf(active) : 0);
  const ratio = RATIO[project.brief.format];

  // Many scenes scroll sideways; the one that plays stays in view.
  useEffect(() => {
    const card = row.current?.querySelector('[data-active]');
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeIndex]);

  const narrow = compact ? 'minmax(34px,64px)' : 'minmax(76px,150px)';
  const columns = scenes.map((_, i) => (i === activeIndex ? 'var(--card)' : narrow)).join(' ');
  const PlayIcon = player.playing ? Pause : Play;
  const playLabel = player.playing ? 'Pause' : 'Abspielen';

  return (
    <section
      aria-label="Szenen"
      className={cn(
        'flex min-w-0 flex-col',
        compact
          ? 'flex-none'
          : 'min-h-0 flex-[1_1_700px] gap-4 rounded-[28px] bg-hover-alt px-[26px] pt-[22px] pb-4'
      )}
    >
      <div
        className={cn('[container-type:size]', compact ? 'h-68 px-3 pt-1 pb-3' : 'min-h-0 flex-1')}
      >
        <div
          ref={row}
          className="grid h-full items-center gap-1.5 overflow-x-auto overflow-y-hidden [justify-content:safe_center] [scrollbar-width:thin] md:gap-2.5"
          style={
            {
              '--card': `min(${(ratio * 100).toFixed(2)}cqh, ${scenes.length > 1 ? 72 : 100}cqw)`,
              gridTemplateColumns: columns || 'var(--card)',
            } as React.CSSProperties
          }
        >
          <div
            className="relative col-start-(--col) row-start-1 w-(--card) overflow-hidden rounded-[22px] bg-black shadow-lg"
            style={{ '--col': activeIndex + 1, aspectRatio: ratio } as React.CSSProperties}
          >
            <iframe
              ref={frame}
              src={player.src}
              title={`Vorschau von „${project.title}“`}
              tabIndex={-1}
              className="absolute inset-0 size-full border-0"
              allow="autoplay; fullscreen"
            />
            {!player.ready && active && !active.out && (
              <SceneStill key={active.id} projectId={project.id} scene={active} />
            )}
            {active?.out && (
              <span className="absolute inset-0 bg-black">
                <span className="absolute inset-0 opacity-35">
                  <SceneStill projectId={project.id} scene={active} />
                </span>
              </span>
            )}
          </div>
          {scenes.map((scene, i) => {
            const column = { gridColumnStart: i + 1 };
            if (i === activeIndex) {
              return (
                <div
                  key={scene.id}
                  data-active
                  className="relative row-start-1 w-(--card) overflow-hidden rounded-[22px]"
                  style={{ ...column, aspectRatio: ratio }}
                >
                  {appView && <AppOverlay />}
                  {!open && (
                    <button
                      type="button"
                      aria-label={`${scene.name} bearbeiten`}
                      className="absolute inset-0 flex cursor-pointer items-end justify-center rounded-[22px] pb-2 outline-offset-[-4px] md:pb-4"
                      onClick={() => onOpen(scene)}
                    >
                      {!appView && (
                        <span className="inline-flex min-h-8 max-w-[92%] items-center gap-2 rounded-xl bg-white px-2.5 text-sm font-bold text-grey-900 shadow-lg md:min-h-10 md:px-4 md:text-base">
                          <Pencil className="size-4 shrink-0" aria-hidden />
                          <span className="truncate">
                            {compact ? scene.name : `${scene.name} bearbeiten`}
                          </span>
                        </span>
                      )}
                    </button>
                  )}
                </div>
              );
            }
            return (
              <button
                key={scene.id}
                type="button"
                aria-label={
                  compact
                    ? `${scene.name} ${scene.out ? 'raus' : formatTime(scene.duration)}`
                    : undefined
                }
                className="relative row-start-1 h-[56cqh] cursor-pointer overflow-hidden rounded-2xl text-left"
                style={column}
                onClick={() => (open ? onOpen(scene) : onJump(scene))}
              >
                <span className={cn('absolute inset-0', scene.out && 'opacity-35')}>
                  <SceneStill projectId={project.id} scene={scene} />
                </span>
                {!compact && (
                  <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent px-2.5 pt-11 pb-3 text-white">
                    <span className="block text-base leading-tight font-bold [overflow-wrap:anywhere] hyphens-auto">
                      {scene.name}
                    </span>{' '}
                    <span className="block text-sm">
                      {scene.out ? 'raus' : formatTime(scene.duration)}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {player.error && (
        <p role="alert" className="px-4 text-center text-sm">
          {player.error}
        </p>
      )}

      <div aria-hidden className={cn('flex flex-none gap-1', compact && 'px-4')}>
        {scenes
          .filter((s) => !s.out)
          .map((scene) => (
            <span
              key={scene.id}
              className="h-1.5 min-w-1 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-700"
              style={{ flex: `${scene.duration} 1 0` }}
            >
              <span
                className="block h-full rounded-full bg-primary-600 dark:bg-primary-400"
                style={{
                  width: `${Math.min(1, Math.max(0, (player.time - scene.start) / scene.duration)) * 100}%`,
                }}
              />
            </span>
          ))}
      </div>

      {compact ? (
        <div className="flex flex-none items-center pr-1.5 pl-4">
          <span className="flex-1 text-[15px] text-muted-foreground tabular-nums">
            {formatTime(player.time)} / {formatTime(total)}
          </span>
          {tools}
          <button
            type="button"
            aria-label={playLabel}
            onClick={player.toggle}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-xl"
          >
            <PlayIcon className="size-5 fill-current" aria-hidden />
          </button>
        </div>
      ) : (
        <div className="flex flex-none items-center gap-2.5">
          <div className="flex min-h-11 flex-1 items-center gap-2.5 text-[15px] text-muted-foreground">
            <Switch id={`${id}-app`} checked={appView} onCheckedChange={setAppView} />
            <label htmlFor={`${id}-app`} className="cursor-pointer">
              App-Ansicht
            </label>
          </div>
          <button
            type="button"
            aria-label={playLabel}
            onClick={player.toggle}
            className="inline-flex size-13 cursor-pointer items-center justify-center rounded-full bg-foreground text-background"
          >
            <PlayIcon className="size-5.5 fill-current" aria-hidden />
          </button>
          <span className="flex-1 text-right text-[15px] text-muted-foreground tabular-nums">
            {formatTime(player.time)} / {formatTime(total)}
          </span>
        </div>
      )}
    </section>
  );
}
