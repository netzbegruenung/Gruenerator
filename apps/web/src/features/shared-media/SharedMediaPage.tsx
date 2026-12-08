import { Button } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { FaInstagram } from 'react-icons/fa';
import { useParams } from 'react-router-dom';

import AudioPlayer from '../../components/common/AudioPlayer';
import LoginRequired from '../../components/common/LoginRequired/LoginRequired';
import Spinner from '../../components/common/Spinner';
import apiClient from '../../components/utils/apiClient';
import { buildUrl } from '../../config/domains';
import { useCaptionsUrl } from '../../hooks/useCaptionsUrl';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../utils/cn';
import { downloadBlob } from '../../utils/downloadFile';
import { getPublicAppOrigin } from '../../utils/platform';
import { canShare, shareContent, copyToClipboard } from '../../utils/shareUtils';
import { type VttSegment } from '../../utils/webVtt';

const TransferDownloadPage = lazy(() => import('../transfer/components/TransferDownloadPage'));

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

/** German copy per kind; images are the fallback for anything unknown. */
const KIND_WORDS = {
  video: {
    ein: 'ein Video',
    dieses: 'dieses Video',
    geteilt: 'Geteiltes Video',
    noun: 'Video',
    solche: 'solche Videos',
    toolPath: '/subtitler',
    toolPitch: 'Reels mit automatischen Untertiteln und grünem Design',
  },
  audio: {
    ein: 'eine Audiodatei',
    dieses: 'diese Audiodatei',
    geteilt: 'Geteilte Audiodatei',
    noun: 'Audio',
    solche: 'solche Audiodateien',
    toolPath: '/voice',
    toolPitch: 'Ansagen, Vorlesefassungen und Audiodeskriptionen',
  },
  image: {
    ein: 'ein Bild',
    dieses: 'dieses Bild',
    geteilt: 'Geteiltes Bild',
    noun: 'Bild',
    solche: 'solche Bilder',
    toolPath: '/studio',
    toolPitch: 'Sharepics und Bilder mit grünem Design',
  },
} as const;

function kindWords(shareData: ShareData | null) {
  const mediaType = shareData?.mediaType;
  return mediaType === 'video' || mediaType === 'audio' ? KIND_WORDS[mediaType] : KIND_WORDS.image;
}

/** What the bytes behind /download or /stream are, for the file we hand over. */
function fileMeta(shareData: ShareData | null): { mimeType: string; extension: string } {
  if (shareData?.mediaType === 'video') return { mimeType: 'video/mp4', extension: 'mp4' };
  if (shareData?.mediaType === 'audio') {
    const mimeType = shareData.mimeType ?? 'audio/mpeg';
    return { mimeType, extension: mimeType === 'audio/wav' ? 'wav' : 'mp3' };
  }
  return { mimeType: 'image/png', extension: 'png' };
}

interface TransferFields {
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  isPasswordProtected: boolean;
  expiresAt: string | null;
  transferMessage: string | null;
  transferFiles: Array<{ name: string; size: number; mimeType: string }> | null;
}

interface ShareData extends Partial<TransferFields> {
  title: string;
  mediaType: 'video' | 'image' | 'transfer' | 'audio';
  sharerName: string;
  status: 'processing' | 'ready' | 'failed';
  downloadCount?: number;
  /** Transcript of a video made in the subtitler, for the caption track. */
  captions?: VttSegment[] | null;
}

interface ShareApiResponse {
  success: boolean;
  share?: ShareData;
}

const SharedMediaPage = () => {
  const { shareToken } = useParams();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string>('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [canNativeShare, setCanNativeShare] = useState<boolean>(false);
  const [isSharing, setIsSharing] = useState<boolean>(false);

  useEffect(() => {
    const checkShareCapability = async () => {
      const isMobile =
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent
        ) ||
        (navigator.maxTouchPoints > 0 && window.innerWidth <= 768);

      if (!isMobile || !navigator.share || !navigator.canShare) {
        setCanNativeShare(false);
        return;
      }
      try {
        const testFile = new File(['test'], 'test.mp4', { type: 'video/mp4' });
        setCanNativeShare(navigator.canShare({ files: [testFile] }));
      } catch {
        setCanNativeShare(false);
      }
    };
    void checkShareCapability();
  }, []);

  const shareQuery = useQuery<ShareData | null, Error>({
    queryKey: ['share', shareToken],
    queryFn: async () => {
      const response = await apiClient.get<ShareApiResponse>(`/share/${shareToken}`, {
        skipAuthRedirect: true,
      });
      return response.data.success ? (response.data.share ?? null) : null;
    },
    enabled: Boolean(shareToken),
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 5000 : false),
  });

  const shareData = shareQuery.data ?? null;
  const captionsUrl = useCaptionsUrl(shareData?.captions);
  const loading = shareQuery.isLoading;
  const isProcessing = shareData?.status === 'processing';

  const queryErrorMessage = (() => {
    if (!shareQuery.error) return null;
    const status = (shareQuery.error as { response?: { status?: number } })?.response?.status;
    if (status === 410) return 'Dieser Link ist nicht mehr gültig.';
    if (status === 404) return 'Dieses Medium existiert nicht oder wurde gelöscht.';
    return 'Fehler beim Laden des Mediums.';
  })();

  const failedErrorMessage =
    shareData?.status === 'failed'
      ? 'Das Medium konnte nicht verarbeitet werden. Bitte erstelle einen neuen Share-Link.'
      : null;

  const error = manualError ?? queryErrorMessage ?? failedErrorMessage;

  const handleDownload = async () => {
    if (!isAuthenticated) return;

    setDownloadError('');
    setIsDownloading(true);

    try {
      const response = await apiClient.get<Blob>(`/share/${shareToken}/download`, {
        responseType: 'blob',
      });

      const { mimeType, extension } = fileMeta(shareData);

      const blob = new Blob([response.data as BlobPart], { type: mimeType });
      const filename = `${shareData?.title || 'media'}_gruenerator.${extension}`.replace(
        /[^a-zA-Z0-9_.-]/g,
        '_'
      );

      await downloadBlob(blob, filename);

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      const error = err as unknown;
      if ((error as { response?: { status?: number } })?.response?.status === 410) {
        setManualError('Dieser Link ist nicht mehr gültig.');
      } else {
        setDownloadError('Download fehlgeschlagen. Bitte versuche es erneut.');
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareTitle = shareData?.title || 'Geteiltes Medium';

    if (canShare()) {
      try {
        await shareContent({
          title: shareTitle,
          text: `Schau dir ${kindWords(shareData).dieses} an: ${shareTitle}`,
          url: shareUrl,
        });
      } catch {
        await copyToClipboard(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } else {
      await copyToClipboard(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShareToInstagram = useCallback(async () => {
    setIsSharing(true);
    try {
      // Video and image now have separate routes; /preview is images only for
      // new consumers.
      const path =
        shareData?.mediaType === 'video' || shareData?.mediaType === 'audio'
          ? `/share/${shareToken}/stream`
          : `/share/${shareToken}/preview`;
      const response = await apiClient.get<Blob>(path, { responseType: 'blob' });
      const blob = response.data as Blob;
      const { mimeType, extension } = fileMeta(shareData);
      const file = new File([blob], `gruenerator_media.${extension}`, { type: mimeType });

      await navigator.share({
        files: [file],
        title: shareData?.title || 'Grünerator Media',
        text: '',
      });
    } catch (err) {
      const error = err as unknown;
      if ((error as { name?: string })?.name !== 'AbortError') {
        console.error('Share failed:', error);
      }
    } finally {
      setIsSharing(false);
    }
  }, [shareToken, shareData?.title, shareData?.mediaType]);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-lg bg-background-alt">
        <div className="bg-background rounded-xl shadow-lg max-w-[500px] w-full overflow-hidden border border-grey-200 dark:border-grey-700">
          <div className="p-2xl text-center">
            <div className="size-12 border-4 border-grey-200 border-t-secondary-600 rounded-full animate-spin mx-auto mb-md" />
            <p className="text-muted-foreground m-0">Medium wird geladen...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-lg bg-background-alt">
        <div className="bg-background rounded-xl shadow-lg max-w-[500px] w-full overflow-hidden border border-grey-200 dark:border-grey-700">
          <div className="p-2xl text-center">
            <svg
              className="text-grey-400 mb-md"
              width="64"
              height="64"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
            <h2 className="m-0 mb-sm text-foreground-heading">Fehler</h2>
            <p className="text-grey-400 m-0">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (isProcessing) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-lg bg-background-alt">
        <div className="bg-background rounded-xl shadow-lg max-w-[500px] w-full overflow-hidden border border-grey-200 dark:border-grey-700">
          <div className="p-2xl text-center">
            <div className="size-12 border-4 border-grey-200 border-t-secondary-600 rounded-full animate-spin mx-auto mb-md" />
            <h2 className="m-0 mb-sm text-foreground-heading">
              {shareData?.mediaType === 'video'
                ? 'Video wird gerendert...'
                : 'Bild wird verarbeitet...'}
            </h2>
            <p className="text-grey-400 m-0">
              Das Medium wird gerade vorbereitet. Dies kann einige Minuten dauern.
            </p>
            <p className="text-sm mt-md text-muted-foreground">
              Diese Seite aktualisiert sich automatisch.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Transfer downloads get their own dedicated page
  if (shareData?.mediaType === 'transfer' && shareToken) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh items-center justify-center bg-background-alt">
            <Spinner />
          </div>
        }
      >
        <TransferDownloadPage
          shareToken={shareToken}
          shareData={{
            fileName: shareData.fileName ?? null,
            fileSize: shareData.fileSize ?? null,
            mimeType: shareData.mimeType ?? null,
            sharerName: shareData.sharerName,
            downloadCount: shareData.downloadCount ?? 0,
            isPasswordProtected: shareData.isPasswordProtected ?? false,
            expiresAt: shareData.expiresAt ?? null,
            transferMessage: shareData.transferMessage ?? null,
            transferFiles: shareData.transferFiles ?? null,
          }}
        />
      </Suspense>
    );
  }

  const isVideo = shareData?.mediaType === 'video';
  const isAudio = shareData?.mediaType === 'audio';
  const words = kindWords(shareData);

  return (
    <div className="min-h-dvh flex items-center justify-center p-lg max-md:p-md max-md:items-start bg-background-alt">
      <div className="relative bg-background rounded-xl shadow-lg border border-grey-200 dark:border-grey-700 flex max-w-[1400px] max-md:flex-col max-md:w-full overflow-hidden">
        <button
          className="absolute top-md right-md z-10 bg-none border-none p-0 cursor-pointer transition-transform duration-200 hover:scale-105 max-md:hidden"
          onClick={handleShare}
          title={copied ? 'Link kopiert!' : 'Klicken zum Teilen'}
          aria-label={copied ? 'Link kopiert' : 'Link zum Teilen kopieren'}
        >
          <QRCodeSVG
            value={`${getPublicAppOrigin()}${window.location.pathname}${window.location.search}`}
            size={64}
            level="M"
            aria-hidden
          />
          {copied && (
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary-600 text-white px-sm py-xxs rounded-sm text-xs whitespace-nowrap">
              Kopiert!
            </span>
          )}
        </button>
        <div className="shrink-0 flex items-center justify-center bg-background-alt">
          {isVideo ? (
            <div className="flex flex-col items-center">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption -- Spur nur, wenn ein Transkript vorliegt (kein leerer Platzhalter), sonst Hinweis, siehe #6269 */}
              <video
                className="block max-h-[80vh] max-md:max-h-[50vh] max-md:w-full"
                controls
                preload="metadata"
                playsInline
              >
                <source src={`${baseURL}/share/${shareToken}/stream`} type="video/mp4" />
                {captionsUrl && (
                  <track kind="captions" srcLang="de" label="Deutsch" src={captionsUrl} />
                )}
                Dein Browser unterstützt keine Video-Wiedergabe.
              </video>
              {!captionsUrl && (
                <p className="px-md py-xs text-xs text-foreground-muted">
                  Zu diesem Video liegt kein Transkript vor, daher gibt es keine Untertitelspur.
                </p>
              )}
            </div>
          ) : isAudio ? (
            <div className="w-[min(90vw,32rem)] p-lg">
              <AudioPlayer
                src={`${baseURL}/share/${shareToken}/stream`}
                title={shareData?.title || words.geteilt}
              />
            </div>
          ) : (
            <picture>
              {/* Detail view: a large WebP/AVIF variant is plenty for an 80vh
                  contain layout and a fraction of the original's weight. The
                  original stays the download/Instagram source. */}
              <source
                srcSet={`${baseURL}/share/${shareToken}/preview?w=1200&fmt=avif`}
                type="image/avif"
              />
              <source
                srcSet={`${baseURL}/share/${shareToken}/preview?w=1200&fmt=webp`}
                type="image/webp"
              />
              <img
                src={`${baseURL}/share/${shareToken}/preview?w=1200&fmt=webp`}
                alt={shareData?.title || 'Geteiltes Bild'}
                decoding="async"
                className="block max-h-[80vh] max-w-full object-contain max-md:max-h-[50vh] max-md:w-full"
              />
            </picture>
          )}
        </div>

        <div className="flex flex-col p-lg min-w-[280px] max-md:text-center max-md:min-w-0">
          <div className="flex-1">
            <p className="m-0 mb-sm text-base text-foreground">
              <strong>{shareData?.sharerName || 'Jemand'}</strong> hat {words.ein} mit dir geteilt
            </p>
            <h1 className="m-0 mb-sm text-[1.75rem] text-foreground-heading">
              {shareData?.title || words.geteilt}
            </h1>

            <div className="mt-xl">
              {!isAuthenticated ? (
                <LoginRequired
                  variant="inline"
                  title={`${words.noun} herunterladen`}
                  message={`Melde dich an, um ${words.dieses} herunterzuladen.`}
                />
              ) : downloadSuccess ? (
                <div className="flex items-center gap-sm p-md bg-background rounded-sm text-secondary-600 dark:text-secondary-400 border border-grey-200 dark:border-grey-700">
                  <svg
                    className="shrink-0"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22,4 12,14.01 9,11.01" />
                  </svg>
                  <span>Download gestartet!</span>
                </div>
              ) : (
                <>
                  <div className={cn('flex gap-sm', 'max-md:flex-col [&_button]:max-md:w-full')}>
                    <Button
                      variant="brand"
                      size="brand"
                      onClick={handleDownload}
                      disabled={isDownloading}
                    >
                      {isDownloading ? 'Wird geladen...' : `${words.noun} herunterladen`}
                    </Button>
                    <Button variant="brand" size="brand" onClick={handleShare}>
                      {copied ? 'Link kopiert!' : 'Link teilen'}
                    </Button>
                    {canNativeShare && (
                      <Button
                        variant="brand"
                        size="brand"
                        onClick={handleShareToInstagram}
                        disabled={isSharing}
                        title="Auf Instagram posten"
                      >
                        {isSharing ? <Spinner size="small" white /> : <FaInstagram />}
                        Posten
                      </Button>
                    )}
                  </div>

                  {downloadError && (
                    <div className="text-[var(--error-red)] text-sm mt-sm">{downloadError}</div>
                  )}
                </>
              )}
            </div>

            <div className="mt-lg pt-md border-t border-grey-200 dark:border-grey-700">
              <p className="m-0 text-sm text-grey-400">
                Willst du auch {words.solche} erstellen? Mit dem{' '}
                <a
                  href={buildUrl(words.toolPath)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-secondary-600 dark:text-secondary-400 underline"
                >
                  Grünerator
                </a>{' '}
                kannst du {words.toolPitch} erstellen!
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SharedMediaPage;
