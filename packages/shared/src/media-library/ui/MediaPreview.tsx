import { HiOutlineMusicalNote, HiPlay } from 'react-icons/hi2';

import { cn } from '../../utils/cn.js';
import { formatAudioDuration } from '../../utils/formatAudioDuration.js';

import { MediaThumb } from './MediaThumb.js';
import { type SharedMediaUrlOptions } from './SharedMediaPicture.js';

import type { MediaItem } from '../types.js';

export function mediaLabel(item: MediaItem): string {
  return item.altText || item.title || item.originalFilename || 'Medium';
}

/** The streamable/original URL of a video or audio item (not for `<img>`). */
export function mediaStreamUrl(item: MediaItem, options: SharedMediaUrlOptions = {}): string {
  const base = options.baseUrl ?? '/api';
  const path = item.mediaType === 'audio' ? 'stream' : 'preview';
  const url = `${base}/share/${item.shareToken}/${path}`;
  return options.resolveUrl ? options.resolveUrl(url) : url;
}

export interface MediaPreviewProps extends SharedMediaUrlOptions {
  item: MediaItem;
  /**
   * `contain` keeps the whole motif (gallery cards, detail view); `cover` fills
   * the box (compact picker tiles).
   */
  fit?: 'contain' | 'cover';
  /** Detail view: playable video and audio, larger image variant. */
  detail?: boolean;
  priority?: boolean;
  sizes?: string;
  className?: string;
  /** Detail view of a video: WebVTT URL of its transcript, rendered as the captions track. */
  captionsUrl?: string | null;
}

/**
 * One media item, whatever its type: the responsive image, a video (its poster in
 * tiles, else a muted first frame; with controls in the detail view) or an audio
 * placeholder/player. Fills its parent; the parent sets the box.
 */
export function MediaPreview({
  item,
  fit = 'contain',
  detail = false,
  priority,
  sizes,
  className,
  captionsUrl,
  ...urlOptions
}: MediaPreviewProps) {
  const media = cn('size-full', fit === 'cover' ? 'object-cover' : 'object-contain', className);

  if (item.mediaType === 'video') {
    return detail ? (
      // eslint-disable-next-line jsx-a11y/media-has-caption -- the track exists only with a transcript (no empty placeholder, #6269); without one the dialog offers "Untertitel erzeugen"
      <video
        src={mediaStreamUrl(item, urlOptions)}
        controls
        playsInline
        preload="metadata"
        className={media}
      >
        {captionsUrl && <track kind="captions" srcLang="de" label="Deutsch" src={captionsUrl} />}
      </video>
    ) : (
      <span className="relative block size-full">
        {item.thumbnailUrl ? (
          // The poster frame, as image variants; no request touches the video.
          <MediaThumb
            item={item}
            alt={mediaLabel(item)}
            priority={priority}
            sizes={sizes}
            className={media}
            {...urlOptions}
          />
        ) : (
          <video
            src={mediaStreamUrl(item, urlOptions)}
            muted
            playsInline
            preload="metadata"
            aria-hidden
            className={media}
          />
        )}
        <span
          aria-hidden
          className="absolute inset-0 m-auto flex size-10 items-center justify-center rounded-full bg-[#0f1210]/60 text-white backdrop-blur-sm"
        >
          <HiPlay className="size-5" />
        </span>
      </span>
    );
  }

  if (item.mediaType === 'audio') {
    return detail ? (
      <span className="flex size-full items-center justify-center p-md">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- user upload from the media library, no transcript exists (same stance as #6269) */}
        <audio src={mediaStreamUrl(item, urlOptions)} controls className="w-full" />
      </span>
    ) : (
      <span className="flex size-full flex-col items-center justify-center gap-1 text-grey-500">
        <HiOutlineMusicalNote className="size-8" aria-hidden />
        {item.duration ? (
          <span className="text-xs">{formatAudioDuration(item.duration)}</span>
        ) : null}
      </span>
    );
  }

  return (
    <MediaThumb
      item={item}
      alt={mediaLabel(item)}
      priority={priority}
      sizes={sizes}
      fallbackWidth={detail ? 800 : undefined}
      className={media}
      {...urlOptions}
    />
  );
}
