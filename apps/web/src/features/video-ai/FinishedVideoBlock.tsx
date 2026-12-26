/**
 * "Fertiges Video" on the KI-Schnitt page: the two ways on (server render as
 * the main one, hand-off to the editor beside its consequence) and, once a render of the shown
 * version exists, its card with preview, download, post texts and cover.
 */
import {
  type VideoAiPostTexts,
  type VideoAiProjectDto,
  type VideoAiRenderDto,
} from '@gruenerator/contracts';
import { buildSharedMediaSrcSet } from '@gruenerator/shared/media-library';
import { Button, announce, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { useId } from 'react';
import { toast } from 'sonner';

import { formatTime, isPortrait } from './format';
import { useProjectStore } from './useProjectStore';
import { createRender, isRenderRunning, timelineQuery } from './videoAiApi';

import { SharedMediaImage } from '@/components/common/SharedMediaImage';
import { resolveApiAssetUrl } from '@/utils/platform';
import { copyToClipboard } from '@/utils/shareUtils';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
const shareUrl = (token: string, kind: 'stream' | 'download') =>
  resolveApiAssetUrl(`${baseURL}/share/${token}/${kind}`);

/** The cover, or the video's own first frame while there is none. */
const posterUrl = (token: string) =>
  buildSharedMediaSrcSet(token, {
    baseUrl: baseURL,
    resolveUrl: resolveApiAssetUrl,
    fallbackWidth: 800,
  }).src;

const PLATFORM_LABEL = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube_shorts: 'YouTube Shorts',
  linkedin: 'LinkedIn',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
} as const satisfies Record<keyof VideoAiPostTexts, string>;

function PostTexts({ texts }: { texts: VideoAiPostTexts }) {
  const platforms = (Object.keys(PLATFORM_LABEL) as (keyof typeof PLATFORM_LABEL)[]).filter(
    (p) => typeof texts[p] === 'string'
  );
  const copy = async (platform: keyof typeof PLATFORM_LABEL) => {
    try {
      await copyToClipboard(texts[platform] ?? '');
      announce(`Text für ${PLATFORM_LABEL[platform]} kopiert.`);
    } catch {
      announce(`Der Text für ${PLATFORM_LABEL[platform]} ließ sich nicht kopieren.`);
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
  const timeline = useQuery(timelineQuery(project.id, version));
  const portrait = isPortrait(project);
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
            poster={posterUrl(cover ?? video)}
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
  unsavedCaptions,
}: {
  project: VideoAiProjectDto;
  onEditor: () => void;
  editorPending: boolean;
  /** Caption edits that neither way on would take along. */
  unsavedCaptions: boolean;
}) {
  const id = useId();
  const { refetch } = useProjectStore(project);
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
    onSuccess: refetch,
    onError: (error: Error) => toast.error(error.message),
  });
  const status = running
    ? render?.status === 'queued'
      ? 'Das Video wartet auf den Start …'
      : 'Das Video wird gerendert …'
    : otherRunning
      ? `Version ${otherRunning.version} wird gerendert …`
      : '';
  useAnnouncement(status);
  if (project.handedOff && renders.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-finished`} className="space-y-sm">
      <h2 id={`${id}-finished`} className="text-lg font-semibold text-foreground-heading">
        Fertiges Video
      </h2>
      {!project.handedOff && (
        <>
          {unsavedCaptions && (
            <p className="text-sm">
              Deine geänderten Untertitel sind noch nicht gespeichert und kämen hier nicht mit.
            </p>
          )}
          <Button
            size="lg"
            className="w-full"
            onClick={() => start.mutate()}
            disabled={start.isPending || running}
          >
            {(start.isPending || running) && <Loader2 className="animate-spin" aria-hidden />}
            Fertiges Video erstellen
          </Button>
          <div className="flex flex-col gap-xs sm:flex-row sm:items-center sm:gap-sm">
            <Button
              variant="outline"
              onClick={onEditor}
              disabled={editorPending}
              aria-describedby={`${id}-editor`}
            >
              Im Editor weiterbearbeiten
            </Button>
            <p id={`${id}-editor`} className="text-xs text-muted-foreground">
              Danach endet die Korrektur mit der KI; im Editor geht alles von Hand weiter. Der
              Editor läuft am besten am Computer.
            </p>
          </div>
        </>
      )}
      {status && <p>{status}</p>}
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
