/**
 * "Fertiges Video" on the KI-Schnitt page: caption look, framing hint per
 * shot, the two ways on (server render or hand-off to the editor) and, once a
 * render of the shown version exists, its card with preview, download, post
 * texts and cover.
 */
import {
  type VideoAiCaptionTemplate,
  type VideoAiPostTexts,
  type VideoAiProjectDto,
  type VideoAiRenderDto,
  VIDEO_AI_CAPTION_LOOKS,
  videoAiCaptionTemplateSchema,
} from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import {
  applyOps,
  createRender,
  getTimeline,
  isRenderRunning,
  projectQueryKey,
} from './videoAiApi';

import { SharedMediaImage } from '@/components/common/SharedMediaImage';
import { resolveApiAssetUrl } from '@/utils/platform';
import { copyToClipboard } from '@/utils/shareUtils';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
const shareUrl = (token: string, kind: 'stream' | 'download') =>
  resolveApiAssetUrl(`${baseURL}/share/${token}/${kind}`);

const CAPTION_TEMPLATES = videoAiCaptionTemplateSchema.options;

const PLATFORM_LABEL = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube_shorts: 'YouTube Shorts',
  linkedin: 'LinkedIn',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
} as const satisfies Record<keyof VideoAiPostTexts, string>;

const formatTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function CaptionPicker({ project }: { project: VideoAiProjectDto }) {
  const id = useId();
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: (template: VideoAiCaptionTemplate) =>
      applyOps(project.id, {
        baseVersion: project.version ?? 1,
        ops: [{ kind: 'set_captions', enabled: true, template }],
      }),
    onSuccess: (next) => queryClient.setQueryData(projectQueryKey(project.slugSuffix), next),
    onError: (error: Error) => toast.error(error.message),
  });
  const captions = project.edl?.captions;
  const current = set.isPending ? set.variables : (captions?.template ?? null);
  return (
    <fieldset className="space-y-xs" aria-busy={set.isPending}>
      <legend className="text-sm font-medium text-foreground-heading">Untertitel-Vorlage</legend>
      <div className="grid grid-cols-4 gap-xs">
        {CAPTION_TEMPLATES.map((template) => {
          const look = VIDEO_AI_CAPTION_LOOKS[template];
          return (
            <label
              key={template}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-grey-200 p-xs text-xs has-[:checked]:border-primary-600 has-[:checked]:ring-2 has-[:checked]:ring-primary-600 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 dark:border-grey-700"
            >
              <input
                type="radio"
                name={`${id}-captions`}
                className="sr-only"
                checked={captions?.enabled !== false && template === current}
                onChange={() => {
                  if (!set.isPending) set.mutate(template);
                }}
              />
              <span
                aria-hidden
                className="flex h-10 w-full items-center justify-center rounded bg-grey-700 text-[11px] font-bold leading-none text-white"
              >
                <span
                  className="rounded-sm px-1 py-0.5"
                  style={{
                    background: look.bar ?? 'transparent',
                    textShadow: look.shadow ? '0 1px 2px rgba(0,0,0,.7)' : 'none',
                  }}
                >
                  Das{' '}
                  <span
                    className="rounded-sm px-0.5"
                    style={{
                      color: look.highlight,
                      background: look.highlightBackground ?? 'transparent',
                    }}
                  >
                    Wort
                  </span>
                </span>
              </span>
              <span>{look.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A version's timeline never changes, so it is fetched once. */
function useTimeline(projectId: string, version: number) {
  return useQuery({
    queryKey: ['video-ai-timeline', projectId, version],
    queryFn: () => getTimeline(projectId, version),
    retry: false,
    staleTime: Infinity,
  });
}

/** Framing per shot, from the compiled timeline; nothing while it is not there. */
function FramingHints({ project }: { project: VideoAiProjectDto }) {
  const version = project.version ?? 1;
  const timeline = useTimeline(project.id, version);
  const pieces = (timeline.data?.pieces ?? []).filter((p) => p.crop);
  if (pieces.length === 0) return null;
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium text-foreground-heading">Ausschnitt</p>
      <ul className="space-y-0.5 text-grey-500">
        {pieces.map((p, i) => (
          <li key={`${p.unitId}-${p.outStart}`}>
            Einstellung {i + 1} ({formatTime(p.outStart)}–{formatTime(p.outEnd)}):{' '}
            {p.crop?.mode === 'fit' ? 'ganzes Bild' : 'folgt der Person'}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PostTexts({ texts }: { texts: VideoAiPostTexts }) {
  const [status, setStatus] = useState('');
  const platforms = (Object.keys(PLATFORM_LABEL) as (keyof typeof PLATFORM_LABEL)[]).filter(
    (p) => typeof texts[p] === 'string'
  );
  const copy = async (platform: keyof typeof PLATFORM_LABEL) => {
    try {
      await copyToClipboard(texts[platform] ?? '');
      setStatus(`Text für ${PLATFORM_LABEL[platform]} kopiert.`);
    } catch {
      setStatus(`Der Text für ${PLATFORM_LABEL[platform]} ließ sich nicht kopieren.`);
    }
  };
  return (
    <div className="space-y-xs">
      <h3 className="text-sm font-medium text-foreground-heading">Post-Texte</h3>
      {platforms.map((platform) => (
        <details key={platform} className="rounded-lg border border-grey-200 dark:border-grey-700">
          <summary className="cursor-pointer p-xs text-sm">{PLATFORM_LABEL[platform]}</summary>
          <div className="space-y-xs p-xs pt-0">
            <p className="whitespace-pre-wrap text-sm">{texts[platform]}</p>
            <Button variant="outline" size="sm" onClick={() => void copy(platform)}>
              Kopieren
              <span className="sr-only"> ({PLATFORM_LABEL[platform]})</span>
            </Button>
          </div>
        </details>
      ))}
      <p role="status" className="sr-only">
        {status}
      </p>
    </div>
  );
}

function RenderCard({
  render,
  project,
  title,
}: {
  render: VideoAiRenderDto;
  project: VideoAiProjectDto;
  title: string;
}) {
  const version = render.version;
  const timeline = useTimeline(project.id, version);
  const portrait = project.brief.format === '9:16' || project.brief.format === '4:5';
  const video = render.videoShareToken;
  const cover = render.coverShareToken;
  return (
    <div className="space-y-sm rounded-xl border border-grey-200 p-sm dark:border-grey-700">
      <h3 className="text-sm font-medium text-foreground-heading">{title}</h3>
      {video && (
        <div className={portrait ? 'mx-auto w-full max-w-[16rem]' : 'w-full'}>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- die Untertitel sind ins Bild eingebrannt */}
          <video
            controls
            playsInline
            preload="metadata"
            aria-label="Vorschau des fertigen Videos"
            className={`w-full rounded-lg bg-black ${portrait ? 'aspect-[9/16]' : 'aspect-video'}`}
          >
            <source src={shareUrl(video, 'stream')} type="video/mp4" />
          </video>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-sm text-sm">
        {timeline.data && <span>Dauer: {formatTime(timeline.data.duration)}</span>}
        {video && (
          <Button asChild variant="outline" size="sm">
            <a href={shareUrl(video, 'download')} download>
              <Download className="mr-xs size-4" aria-hidden /> Herunterladen
            </a>
          </Button>
        )}
      </div>
      {render.postTexts && <PostTexts texts={render.postTexts} />}
      {cover && (
        <div className="space-y-xs">
          <h3 className="text-sm font-medium text-foreground-heading">Cover</h3>
          <SharedMediaImage
            shareToken={cover}
            alt="Cover des fertigen Videos"
            fallbackWidth={600}
            className="max-h-64 rounded-lg"
          />
          <Button asChild variant="outline" size="sm">
            <a href={shareUrl(cover, 'download')} download>
              <Download className="mr-xs size-4" aria-hidden /> Cover herunterladen
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}

export function FinishedVideoBlock({
  project,
  onEditor,
  editorPending,
}: {
  project: VideoAiProjectDto;
  onEditor: () => void;
  editorPending: boolean;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const version = project.version ?? 1;
  const renders = project.renders ?? [];
  const render = renders.find((r) => r.version === version) ?? null;
  const running = isRenderRunning(render);
  // Renders of other versions: a running one as status, the newest ready one as a card.
  const otherRunning = renders.find((r) => r.version !== version && isRenderRunning(r)) ?? null;
  const olderReady =
    render?.status === 'ready'
      ? null
      : (renders.find((r) => r.version !== version && r.status === 'ready') ?? null);
  const start = useMutation({
    mutationFn: () => createRender(project.id, version),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: projectQueryKey(project.slugSuffix) }),
    onError: (error: Error) => toast.error(error.message),
  });
  if (project.handedOff && renders.length === 0) return null;
  const status = running
    ? render?.status === 'queued'
      ? 'Das Video wartet auf den Start …'
      : 'Das Video wird gerendert …'
    : otherRunning
      ? `Version ${otherRunning.version} wird gerendert …`
      : '';
  return (
    <section aria-labelledby={`${id}-finished`} className="space-y-sm">
      <h2 id={`${id}-finished`} className="text-lg font-semibold text-foreground-heading">
        Fertiges Video
      </h2>
      {!project.handedOff && (
        <>
          <CaptionPicker project={project} />
          <FramingHints project={project} />
          <div className="flex flex-wrap gap-xs">
            <Button
              className="flex-1"
              onClick={() => start.mutate()}
              disabled={start.isPending || running}
            >
              {(start.isPending || running) && (
                <Loader2 className="mr-xs size-4 animate-spin" aria-hidden />
              )}
              Fertiges Video erstellen
            </Button>
            <Button className="flex-1" onClick={onEditor} disabled={editorPending}>
              Im Editor weiterbearbeiten
            </Button>
          </div>
        </>
      )}
      <p role="status">{status}</p>
      {render?.status === 'failed' && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {render.error ?? 'Das fertige Video hat nicht geklappt.'}
        </p>
      )}
      {render?.status === 'cancelled' && <p>Das Video wurde abgebrochen.</p>}
      {render?.status === 'ready' && (
        <RenderCard render={render} project={project} title="Dein fertiges Video" />
      )}
      {olderReady && (
        <RenderCard
          render={olderReady}
          project={project}
          title={`Fertiges Video von Version ${olderReady.version}`}
        />
      )}
    </section>
  );
}
