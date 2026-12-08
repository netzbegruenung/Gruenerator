import * as React from 'react';

import { cn } from '../lib/cn';

type VideoCardAspect = '9/16' | 'square';

interface VideoCardProps extends Omit<React.ComponentProps<'div'>, 'children'> {
  src: string;
  poster?: string;
  title?: string;
  duration?: number;
  footer?: React.ReactNode;
  overlay?: React.ReactNode;
  aspect?: VideoCardAspect;
  onTitleClick?: (e: React.MouseEvent) => void;
}

const formatDuration = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const aspectClasses: Record<VideoCardAspect, string> = {
  '9/16': 'aspect-[9/16]',
  square: 'aspect-square',
};

const isTouchDevice = () =>
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

function VideoCard({
  src,
  poster,
  title,
  duration,
  footer,
  overlay,
  aspect = '9/16',
  onTitleClick,
  className,
  ...props
}: VideoCardProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = React.useState(false);
  const hoveringRef = React.useRef(false);

  const startPlayback = React.useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!video.src || video.src === '') {
      video.src = src;
    }
    void video
      .play()
      .then(() => setPlaying(true))
      .catch(() => {});
  }, [src]);

  const stopPlayback = React.useCallback(() => {
    setPlaying(false);
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }, []);

  const handleMouseEnter = React.useCallback(() => {
    if (isTouchDevice()) return;
    hoveringRef.current = true;
    startPlayback();
  }, [startPlayback]);

  const handleMouseLeave = React.useCallback(() => {
    if (isTouchDevice()) return;
    hoveringRef.current = false;
    stopPlayback();
  }, [stopPlayback]);

  const handleVideoTap = React.useCallback(
    (e: React.MouseEvent) => {
      if (!isTouchDevice()) return;
      e.stopPropagation();
      if (playing) {
        stopPlayback();
      } else {
        startPlayback();
      }
    },
    [playing, startPlayback, stopPlayback]
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- hover starts the preview; keyboard users use the title button
    <div
      data-slot="video-card"
      className={cn(
        'group relative flex flex-col rounded-lg overflow-hidden bg-black cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg',
        className
      )}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      {...props}
    >
      <div className={cn('relative overflow-hidden', aspectClasses[aspect])}>
        {/* Tap zone for mobile play/pause */}
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- mobile tap-to-play zone over a hover preview; the title button is the keyboard target */}
        <div className="absolute inset-0 z-10" onClick={handleVideoTap} />

        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="none"
          className={cn(
            'absolute inset-0 w-full h-full object-cover transition-opacity duration-300',
            playing ? 'opacity-100' : 'opacity-0'
          )}
          aria-label={title}
        />

        {poster ? (
          <img
            src={poster}
            alt={title || ''}
            className={cn(
              'absolute inset-0 w-full h-full object-cover transition-opacity duration-300',
              playing ? 'opacity-0' : 'opacity-100'
            )}
            loading="lazy"
          />
        ) : (
          <div
            className={cn(
              'absolute inset-0 flex items-center justify-center text-grey-500 text-3xl transition-opacity duration-300',
              playing ? 'opacity-0' : 'opacity-100'
            )}
          >
            ▶
          </div>
        )}

        {/* Gradient + text overlay — fades out when playing */}
        <div
          className={cn(
            'absolute inset-0 flex flex-col justify-end transition-opacity duration-300',
            playing ? 'opacity-0 pointer-events-none' : 'opacity-100'
          )}
        >
          <div className="bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pb-3 pt-12">
            {title &&
              (onTitleClick ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTitleClick(e);
                  }}
                  className="text-white text-sm font-semibold leading-snug line-clamp-2 m-0 p-0 bg-transparent border-none cursor-pointer text-left hover:underline relative z-20"
                >
                  {title}
                </button>
              ) : (
                <p className="text-white text-sm font-semibold leading-snug line-clamp-2 m-0">
                  {title}
                </p>
              ))}
            {duration != null && duration > 0 && (
              <span className="text-white text-xs mt-1 block">{formatDuration(duration)}</span>
            )}
          </div>
        </div>

        {overlay && <div className="absolute inset-0 z-30">{overlay}</div>}
      </div>

      {footer && (
        <div className="bg-background border-t border-grey-200 dark:border-grey-700 px-sm py-sm">
          {footer}
        </div>
      )}
    </div>
  );
}

export { VideoCard, type VideoCardProps, type VideoCardAspect };
