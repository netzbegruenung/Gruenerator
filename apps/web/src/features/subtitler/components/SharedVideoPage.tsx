import { getContractsClient } from '@gruenerator/shared/api';
import { Button } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useState, useEffect, useCallback } from 'react';
import { FaInstagram } from 'react-icons/fa';
import { useParams } from 'react-router-dom';

import LoginRequired from '../../../components/common/LoginRequired/LoginRequired';
import Spinner from '../../../components/common/Spinner';
import apiClient from '../../../components/utils/apiClient';
import { buildUrl } from '../../../config/domains';
import { useCaptionsUrl } from '../../../hooks/useCaptionsUrl';
import { useAuthStore } from '../../../stores/authStore';
import { downloadBlob } from '../../../utils/downloadFile';
import { getPublicAppOrigin } from '../../../utils/platform';
import { canShare, shareContent, copyToClipboard } from '../../../utils/shareUtils';
import { type VttSegment } from '../../../utils/webVtt';

import type React from 'react';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

interface ShareData {
  title: string;
  sharerName: string;
  status: string;
  expiresAt: string;
  /** Transcript for the caption track; absent when the share has none. */
  captions?: VttSegment[] | null;
}

interface ApiError {
  response?: {
    status: number;
  };
}

const SharedVideoPage = () => {
  const { shareToken } = useParams();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [manualExpired, setManualExpired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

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

  const shareQuery = useQuery<ShareData | null, ApiError>({
    queryKey: ['subtitler-share', shareToken],
    queryFn: async () => {
      const res = await getContractsClient().subtitler.getShare({
        params: { shareToken: shareToken ?? '' },
      });
      if (res.status === 200 && res.body.success) {
        return (res.body.share ?? null) as unknown as ShareData | null;
      }
      // Preserve the 404/410 UX: re-surface the status code as a thrown
      // ApiError so the component's queryStatus checks keep working (the
      // contract client resolves non-2xx instead of throwing).
      throw { response: { status: res.status } } as ApiError;
    },
    enabled: Boolean(shareToken),
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === 'rendering' ? 5000 : false),
  });

  const shareData = shareQuery.data ?? null;
  const captionsUrl = useCaptionsUrl(shareData?.captions);
  const loading = shareQuery.isLoading;
  const isRendering = shareData?.status === 'rendering';
  const queryStatus = (shareQuery.error as ApiError | null)?.response?.status;
  const expired = manualExpired || queryStatus === 410;

  const error = (() => {
    if (expired) return null;
    if (shareData?.status === 'failed')
      return 'Das Video konnte nicht gerendert werden. Bitte erstelle einen neuen Share-Link.';
    if (queryStatus === 404) return 'Dieses Video existiert nicht oder wurde gelöscht.';
    if (shareQuery.error) return 'Fehler beim Laden des Videos.';
    return null;
  })();

  const handleDownload = async () => {
    if (!isAuthenticated) return;

    setDownloadError('');
    setIsDownloading(true);

    try {
      const response = await apiClient.get<Blob>(`/subtitler/share/${shareToken}/download`, {
        responseType: 'blob',
      });

      // `responseType: 'blob'` makes axios return a Blob — pass it
      // directly to `new Blob([...])` without re-casting.
      const blob = new Blob([response.data], { type: 'video/mp4' });
      const filename = `${shareData?.title || 'video'}_gruenerator.mp4`.replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );

      await downloadBlob(blob, filename);

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.response?.status === 410) {
        setManualExpired(true);
      } else {
        setDownloadError('Download fehlgeschlagen. Bitte versuche es erneut.');
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareTitle = shareData?.title || 'Geteiltes Video';

    if (canShare()) {
      try {
        await shareContent({
          title: shareTitle,
          text: `Schau dir dieses Video an: ${shareTitle}`,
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
      const response = await apiClient.get<Blob>(`/subtitler/share/${shareToken}/preview`, {
        responseType: 'blob',
      });
      const blob = response.data as Blob;
      const file = new File([blob], 'gruenerator_video.mp4', { type: 'video/mp4' });

      await navigator.share({
        files: [file],
        title: shareData?.title || 'Grünerator Video',
        text: '',
      });
    } catch (error: unknown) {
      const shareError = error as { name: string };
      if (shareError.name !== 'AbortError') {
        console.error('Share failed:', error);
      }
    } finally {
      setIsSharing(false);
    }
  }, [shareToken, shareData?.title]);

  const formatExpiration = (expiresAt: string) => {
    if (!expiresAt) return '';
    const date = new Date(expiresAt);
    return date.toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const CenteredState = ({ children }: { children: React.ReactNode }) => (
    <div className="flex min-h-dvh items-center justify-center bg-background p-lg">
      <div className="flex max-w-[500px] flex-col items-center gap-md text-center">{children}</div>
    </div>
  );

  if (loading) {
    return (
      <CenteredState>
        <Spinner size="large" />
        <p className="text-foreground">Video wird geladen...</p>
      </CenteredState>
    );
  }

  if (expired) {
    return (
      <CenteredState>
        <svg
          className="text-grey-400"
          width="64"
          height="64"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12,6 12,12 16,14" />
        </svg>
        <h2 className="text-xl font-semibold text-foreground-heading">Link abgelaufen</h2>
        <p className="text-foreground">
          Dieser Download-Link ist nicht mehr gültig. Bitte fordere einen neuen Link an.
        </p>
      </CenteredState>
    );
  }

  if (error) {
    return (
      <CenteredState>
        <svg
          className="text-red-500"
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
        <h2 className="text-xl font-semibold text-foreground-heading">Fehler</h2>
        <p className="text-foreground">{error}</p>
      </CenteredState>
    );
  }

  if (isRendering) {
    return (
      <CenteredState>
        <Spinner size="large" />
        <h2 className="text-xl font-semibold text-foreground-heading">Video wird gerendert...</h2>
        <p className="text-foreground">
          Das Video wird gerade vorbereitet. Dies kann einige Minuten dauern.
        </p>
        <p className="text-sm text-grey-400">Diese Seite aktualisiert sich automatisch.</p>
      </CenteredState>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-lg">
      <div className="relative w-full max-w-[900px] overflow-hidden rounded-xl border border-grey-200 bg-background shadow-lg dark:border-grey-700 dark:bg-background-alt">
        <button
          className="absolute right-md top-md z-10 rounded-lg bg-white/90 p-xs shadow-sm backdrop-blur-sm transition-transform hover:scale-105"
          onClick={handleShare}
          title={copied ? 'Link kopiert!' : 'Klicken zum Teilen'}
        >
          <QRCodeSVG
            value={`${getPublicAppOrigin()}${window.location.pathname}${window.location.search}`}
            size={64}
            level="M"
            // qrcode.react setzt `role="img"`; ohne `<title>` fehlt der Textersatz (1.1.1).
            title="QR-Code zu diesem Reel"
          />
          {copied && (
            <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-primary-500/90 text-xs font-medium text-white">
              Kopiert!
            </span>
          )}
        </button>

        <div className="flex flex-col md:flex-row">
          <div className="flex-1 bg-black">
            {/* eslint-disable-next-line jsx-a11y/media-has-caption -- Spur nur, wenn ein Transkript vorliegt (kein leerer Platzhalter), sonst Hinweis, siehe #6269 */}
            <video
              className="block aspect-[9/16] w-full object-contain md:max-h-[70vh]"
              controls
              preload="metadata"
              playsInline
            >
              <source src={`${baseURL}/subtitler/share/${shareToken}/preview`} type="video/mp4" />
              {captionsUrl && (
                <track kind="captions" srcLang="de" label="Deutsch" src={captionsUrl} />
              )}
              Dein Browser unterstützt keine Video-Wiedergabe.
            </video>
            {!captionsUrl && (
              // contrast-ok: steht in beiden Modi auf bg-black, grey-200 (#dcdcdc) dort 15,3:1
              <p className="px-md py-xs text-xs text-grey-200">
                Zu diesem Video liegt kein Transkript vor, daher gibt es keine Untertitelspur.
              </p>
            )}
          </div>

          <div className="flex flex-1 flex-col justify-center gap-md p-lg">
            <p className="text-sm text-grey-500">
              <strong className="text-foreground">{shareData?.sharerName || 'Jemand'}</strong> hat
              ein Reel mit dir geteilt
            </p>
            <h1 className="text-2xl font-bold text-foreground-heading">
              {shareData?.title || 'Geteiltes Video'}
            </h1>

            <div className="flex flex-col gap-sm">
              {!isAuthenticated ? (
                <LoginRequired
                  variant="inline"
                  title="Video herunterladen"
                  message="Melde dich an, um dieses Video herunterzuladen."
                />
              ) : downloadSuccess ? (
                <div className="flex items-center gap-sm text-primary-600 dark:text-primary-400">
                  <svg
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
                  <span className="font-medium">Download gestartet!</span>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-sm max-md:flex-col">
                    <Button onClick={handleDownload} disabled={isDownloading}>
                      {isDownloading ? 'Wird geladen...' : 'Video herunterladen'}
                    </Button>
                    <Button variant="outline" onClick={handleShare}>
                      {copied ? 'Link kopiert!' : 'Link teilen'}
                    </Button>
                    {canNativeShare && (
                      <Button
                        onClick={handleShareToInstagram}
                        disabled={isSharing}
                        title="Auf Instagram posten"
                      >
                        {isSharing ? <Spinner size="small" white /> : <FaInstagram />}
                        Posten
                      </Button>
                    )}
                  </div>

                  {downloadError && <p className="text-sm text-red-600">{downloadError}</p>}
                </>
              )}

              {shareData?.expiresAt && (
                <p className="text-xs text-grey-400">
                  Gültig bis {formatExpiration(shareData.expiresAt)}
                </p>
              )}
            </div>

            <div className="border-t border-grey-200 pt-md dark:border-grey-700">
              <p className="text-sm text-grey-500">
                Willst du auch solche Videos erstellen? Mit dem{' '}
                <a
                  href={buildUrl('/subtitler')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary-600 dark:text-primary-400 hover:underline"
                >
                  Grünerator
                </a>{' '}
                kannst du Reels mit automatischen Untertiteln und grünem Design erstellen!
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SharedVideoPage;
