/**
 * "Teilen": the finished video with its cover and one post text per network.
 * Both can be worked on while the video is still being written.
 */
import {
  type UpdateVideoAiRenderBody,
  VIDEO_AI_POST_PLATFORM_LABELS,
  type VideoAiPostPlatform,
  type VideoAiPostTexts,
  videoAiPostPlatformSchema,
  type VideoAiProjectDto,
  type VideoAiRenderDto,
} from '@gruenerator/contracts';
import { buildSharedMediaSrcSet } from '@gruenerator/shared/media-library';
import { slugifyName } from '@gruenerator/shared/utils';
import { announce, Button, cn, Textarea, useAnnouncement } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ClipStill } from './ClipStill';
import { isIn, sceneViews } from './cut/sceneView';
import { accentButton, line, primaryButton } from './cut/styles';
import { isPortrait } from './format';
import { useProjectStore } from './useProjectStore';
import { apiBase, createRender, isRenderRunning, updateRender } from './videoAiApi';

import { resolveApiAssetUrl } from '@/utils/platform';
import { copyToClipboard } from '@/utils/shareUtils';

const shareUrl = (token: string, kind: 'stream' | 'download') =>
  resolveApiAssetUrl(`${apiBase}/share/${token}/${kind}`);

/** The cover, or the video's own first frame while there is none. */
const posterUrl = (token: string) =>
  buildSharedMediaSrcSet(token, {
    baseUrl: apiBase,
    resolveUrl: resolveApiAssetUrl,
    fallbackWidth: 800,
  }).src;

const MAX_COVERS = 5;
const SAVE_AFTER_MS = 800;

/** One sentence per scene, the chosen one always among them. */
function coverUnits(project: VideoAiProjectDto, chosen: string | null): string[] {
  const firsts = sceneViews(project).flatMap((scene) => {
    const units = scene.sentences.filter(isIn).map((s) => s.unitId);
    return chosen !== null && units.includes(chosen) ? [chosen] : units.slice(0, 1);
  });
  const shown = firsts.slice(0, MAX_COVERS);
  return chosen !== null && firsts.includes(chosen) && !shown.includes(chosen)
    ? [...shown.slice(0, -1), chosen]
    : shown;
}

const hookTitle = (project: VideoAiProjectDto) =>
  project.edl?.overlays.flatMap((o) =>
    o.kind === 'titel' && o.preset === 'hook' ? [o.text] : []
  )[0] ?? project.title;

function Cover({
  project,
  render,
  unit,
  compact,
}: {
  project: VideoAiProjectDto;
  render: VideoAiRenderDto | null;
  unit: string | null;
  compact: boolean;
}) {
  const portrait = isPortrait(project);
  const frame = cn(
    'relative flex-none overflow-hidden bg-black',
    compact ? 'w-[158px] rounded-[18px]' : 'w-[354px] max-w-full rounded-[22px]',
    portrait ? 'aspect-[9/16]' : 'aspect-video'
  );
  const video = render?.videoShareToken;
  if (video) {
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption -- die Untertitel sind ins Bild eingebrannt
      <video
        key={video}
        controls
        playsInline
        preload="none"
        poster={posterUrl(render.coverShareToken ?? video)}
        aria-label="Fertiges Video"
        className={frame}
      >
        <source src={shareUrl(video, 'stream')} type="video/mp4" />
      </video>
    );
  }
  return (
    <div className={frame}>
      <ClipStill projectId={project.id} still={unit} className="size-full" />
      <span
        aria-hidden
        className={cn(
          'absolute inset-x-[10%] top-[12%] text-center leading-tight font-bold text-balance text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.8)]',
          compact ? 'text-sm' : 'text-[26px]'
        )}
      >
        {hookTitle(project)}
      </span>
    </div>
  );
}

function CoverPicker({
  project,
  render,
  compact,
  onPick,
  pending,
}: {
  project: VideoAiProjectDto;
  render: VideoAiRenderDto;
  compact: boolean;
  onPick: (unitId: string) => void;
  /** Chosen, but the new cover is still being made. */
  pending: string | null;
}) {
  const chosen = pending ?? render.coverUnitId ?? null;
  const units = coverUnits(project, chosen);
  if (units.length < 2) return null;
  return (
    <div role="group" aria-label="Titelbild" className="flex min-w-0 flex-col gap-3">
      <span aria-hidden className="font-bold">
        Titelbild
      </span>
      <div className={cn('flex flex-wrap gap-2.5', !compact && 'flex-col')}>
        {units.map((unit, i) => (
          <button
            key={unit}
            type="button"
            aria-label={`Bild ${i + 1}`}
            aria-pressed={unit === chosen}
            disabled={pending !== null}
            onClick={() => onPick(unit)}
            className="relative h-[84px] w-[63px] cursor-pointer overflow-hidden rounded-[10px] border-[3px] border-transparent aria-pressed:border-primary-500"
          >
            <ClipStill projectId={project.id} still={unit} className="size-full" />
            {unit === pending && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function PostText({
  render,
  compact,
  onSave,
}: {
  render: VideoAiRenderDto;
  compact: boolean;
  onSave: (texts: VideoAiPostTexts) => void;
}) {
  const [platform, setPlatform] = useState<VideoAiPostPlatform>('instagram');
  // What was typed here wins over what the page fetches again while the video is written.
  const [typed, setTyped] = useState<VideoAiPostTexts>({});
  const [copied, setCopied] = useState(false);
  const label = VIDEO_AI_POST_PLATFORM_LABELS[platform];
  const text = typed[platform] ?? render.postTexts?.[platform] ?? null;
  const writing = text === null && isRenderRunning(render);

  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  const unsaved = useRef<VideoAiPostTexts>({});
  const timer = useRef(0);
  const flush = () => {
    window.clearTimeout(timer.current);
    if (Object.keys(unsaved.current).length === 0) return;
    save.current(unsaved.current);
    unsaved.current = {};
  };
  useEffect(() => flush, []);

  const copy = async () => {
    try {
      await copyToClipboard(text ?? '');
      setCopied(true);
      announce(`Text für ${label} kopiert.`);
    } catch {
      toast.error('Der Text ließ sich nicht kopieren.');
    }
  };
  return (
    <section aria-labelledby="ki-schnitt-post" className="flex min-w-0 flex-col gap-4">
      <h2
        id="ki-schnitt-post"
        className={cn('m-0 font-semibold', compact ? 'text-xl' : 'text-[26px]')}
      >
        Dein Post
      </h2>
      <div
        role="group"
        aria-label="Netzwerk"
        className={cn('flex gap-1', compact ? '-mx-5 overflow-x-auto px-5' : '-mx-3 flex-wrap')}
      >
        {videoAiPostPlatformSchema.options.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === platform}
            onClick={() => {
              setPlatform(p);
              setCopied(false);
            }}
            className="min-h-11 flex-none cursor-pointer rounded-xl px-3.5 hover:bg-hover-alt aria-pressed:bg-hover-alt aria-pressed:font-bold"
          >
            {VIDEO_AI_POST_PLATFORM_LABELS[p]}
          </button>
        ))}
      </div>
      <div className={cn('flex flex-col rounded-[20px] border p-2', line)}>
        <Textarea
          aria-label={`Post-Text für ${label}`}
          value={text ?? ''}
          disabled={writing}
          placeholder={writing ? 'Wird geschrieben …' : ''}
          rows={compact ? 6 : 8}
          maxLength={5000}
          onChange={(e) => {
            setTyped((t) => ({ ...t, [platform]: e.target.value }));
            setCopied(false);
            unsaved.current = { ...unsaved.current, [platform]: e.target.value };
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(flush, SAVE_AFTER_MS);
          }}
          onBlur={flush}
          className="border-0 bg-transparent px-3 py-2 text-lg shadow-none md:text-lg"
        />
        <button
          type="button"
          disabled={!text}
          onClick={() => void copy()}
          className={cn(accentButton, 'min-h-11 self-end')}
        >
          {copied ? 'Kopiert' : 'Kopieren'}
        </button>
      </div>
    </section>
  );
}

/** On a phone the share sheet is the only way into the photo library. */
function SaveToPhotos({ token, title }: { token: string; title: string }) {
  // The sheet needs a fresh tap; if loading took too long, the second tap has the file ready.
  const [file, setFile] = useState<File | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const ready =
        file ??
        new File([await (await fetch(shareUrl(token, 'download'))).blob()], `${title}.mp4`, {
          type: 'video/mp4',
        });
      setFile(ready);
      try {
        await navigator.share({ files: [ready] });
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        if (name === 'NotAllowedError') toast('Das Video ist geladen. Tipp noch einmal.');
        else if (name !== 'AbortError') throw e;
      }
    },
    onError: () => toast.error('Das Video ließ sich nicht sichern.'),
  });
  return (
    <Button
      className={cn(primaryButton, 'w-full')}
      disabled={save.isPending}
      onClick={() => save.mutate()}
    >
      {save.isPending && (
        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
      )}
      In Fotos sichern
    </Button>
  );
}

const canShareVideo = () =>
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File([], 'video.mp4', { type: 'video/mp4' })] });

export function ShareScreen({
  project,
  compact,
}: {
  project: VideoAiProjectDto;
  compact: boolean;
}) {
  const { refetch } = useProjectStore(project);
  const version = project.version ?? 1;
  const renders = project.renders ?? [];
  const render = renders.find((r) => r.version === version) ?? null;
  const older = renders.find((r) => r.version !== version && r.videoShareToken) ?? null;
  const running = isRenderRunning(render);
  const live = running || render?.status === 'ready' ? render : null;
  const percent = render?.progress ?? 0;

  const start = useMutation({
    mutationFn: () => createRender(project.id, version),
    onSuccess: refetch,
    onError: (error) => toast.error(error.message),
  });
  const change = useMutation({
    // One after another: a text saved during a cover change must not overtake it.
    scope: { id: `video-ai-render-${render?.id ?? ''}` },
    mutationFn: (body: UpdateVideoAiRenderBody) => updateRender(project.id, render?.id ?? '', body),
    onSuccess: refetch,
    onError: (error) => toast.error(error.message),
  });
  const picking = change.isPending ? (change.variables.coverUnitId ?? null) : null;
  const unit = picking ?? live?.coverUnitId ?? coverUnits(project, null)[0] ?? null;

  useAnnouncement(
    running
      ? 'Das Video wird erstellt …'
      : render?.status === 'ready'
        ? 'Das Video ist fertig.'
        : ''
  );

  const title = slugifyName(project.title, 'ki-schnitt');
  const zip = live?.videoShareToken && (
    <a
      href={resolveApiAssetUrl(`${apiBase}/video-ai/projects/${project.id}/renders/${live.id}/zip`)}
      download
    >
      Alles als ZIP
    </a>
  );
  const buttons = live ? (
    <div className={cn('flex gap-3', compact ? 'flex-col' : 'flex-wrap items-center')}>
      {!live.videoShareToken ? (
        <div
          role="progressbar"
          aria-label="Video wird erstellt"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className={cn(
            primaryButton,
            'relative flex items-center justify-center overflow-hidden bg-primary-50 text-primary-800 dark:bg-hover-alt dark:text-primary-100',
            compact ? 'w-full' : 'min-w-[270px]'
          )}
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-primary-200 transition-[width] duration-1000 motion-reduce:transition-none dark:bg-primary-800"
            style={{ width: `${percent}%` }}
          />
          <span className="relative tabular-nums">Video wird erstellt, {percent} %</span>
        </div>
      ) : compact && canShareVideo() ? (
        <SaveToPhotos key={live.videoShareToken} token={live.videoShareToken} title={title} />
      ) : (
        <Button asChild className={cn(primaryButton, compact ? 'w-full' : 'h-14')}>
          <a href={shareUrl(live.videoShareToken, 'download')} download>
            Video herunterladen
          </a>
        </Button>
      )}
      {zip && (
        <Button asChild variant="outline" className={cn(primaryButton, !compact && 'h-14')}>
          {zip}
        </Button>
      )}
    </div>
  ) : (
    <div className="flex flex-col items-start gap-3">
      {render?.status === 'failed' && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {render.error ?? 'Das Video hat nicht geklappt.'}
        </p>
      )}
      {!render && older && (
        <p>Du hast den Schnitt geändert. Das fertige Video ist noch das alte.</p>
      )}
      <div className={cn('flex gap-3', compact ? 'w-full flex-col' : 'flex-wrap items-center')}>
        <Button className={primaryButton} disabled={start.isPending} onClick={() => start.mutate()}>
          {start.isPending && (
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          )}
          {older || render ? 'Neu erstellen' : 'Video erstellen'}
        </Button>
        {older?.videoShareToken && (
          <Button asChild variant="outline" className={primaryButton}>
            <a href={shareUrl(older.videoShareToken, 'download')} download>
              Altes Video herunterladen
            </a>
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'flex min-h-full',
        compact ? 'flex-col gap-7 px-5 pt-3 pb-6' : 'gap-10 p-5 pt-2'
      )}
    >
      <div
        className={cn(
          'flex items-center justify-center',
          compact ? 'justify-start gap-5' : 'min-w-0 flex-1 gap-8 rounded-[28px] bg-hover-alt p-8'
        )}
      >
        <Cover project={project} render={live} unit={unit} compact={compact} />
        {live && (
          <CoverPicker
            project={project}
            render={live}
            compact={compact}
            pending={picking}
            onPick={(coverUnitId) => change.mutate({ coverUnitId })}
          />
        )}
      </div>
      <div className={cn('flex min-w-0 flex-col gap-7', !compact && 'flex-1 justify-center pr-5')}>
        {live && (
          <PostText
            key={live.id}
            render={live}
            compact={compact}
            onSave={(postTexts) => change.mutate({ postTexts })}
          />
        )}
        {buttons}
      </div>
    </div>
  );
}
