import { Film, Image, Music, RotateCw, X } from 'lucide-react';
import { useState } from 'react';

import { textButton } from '../cut/styles';
import { formatTime } from '../format';

import { type Material, type MaterialItem, secondsOf } from './useMaterial';

const ICON = { video: Film, image: Image, audio: Music } as const;

export function MaterialTile({
  item,
  material,
  onRemove,
}: {
  item: MaterialItem;
  material: Material;
  onRemove: () => void;
}) {
  const [unreadable, setUnreadable] = useState(false);
  const Icon = ICON[item.kind];
  const seconds = secondsOf(item);
  const picture = 'absolute inset-0 size-full object-cover';
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-secondary-100 text-secondary-700 dark:bg-grey-800 dark:text-grey-300">
        <span className="absolute inset-0 flex items-center justify-center">
          <Icon className="size-8" aria-hidden />
        </span>
        {item.preview && !unreadable && item.kind === 'video' && item.file && (
          <video
            // The fragment makes Safari paint a frame instead of nothing.
            src={`${item.preview}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            tabIndex={-1}
            aria-hidden
            className={picture}
            onLoadedMetadata={(e) => {
              const { duration } = e.currentTarget;
              if (Number.isFinite(duration)) material.setSeconds(item.key, duration);
            }}
            onError={() => setUnreadable(true)}
          />
        )}
        {item.preview && !unreadable && !(item.kind === 'video' && item.file) && (
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
          <img src={item.preview} alt="" className={picture} onError={() => setUnreadable(true)} />
        )}
        {seconds !== null && item.kind !== 'image' && (
          <span className="absolute bottom-2.5 left-2.5 rounded-[7px] bg-black/70 px-2 text-sm leading-6 text-white tabular-nums">
            {formatTime(seconds)}
          </span>
        )}
        <button
          type="button"
          aria-label={`${item.title} entfernen`}
          onClick={onRemove}
          className="group absolute top-0 right-0 flex size-11 cursor-pointer items-center justify-center"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-black/60 text-white group-hover:bg-black/80">
            <X className="size-4" aria-hidden />
          </span>
        </button>
        {!item.media && !item.error && (
          <div
            role="progressbar"
            aria-label={`${item.title} wird hochgeladen`}
            aria-valuenow={item.progress}
            className="absolute inset-x-0 bottom-0 h-1.5 bg-white/75"
          >
            <div
              className="h-full bg-primary-600 transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${item.progress}%` }}
            />
          </div>
        )}
      </div>
      <span className="truncate text-[15px]" title={item.title}>
        {item.title}
      </span>
      {item.error && (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
          {item.error}
          <button
            type="button"
            className={`${textButton} -ml-3 text-foreground`}
            onClick={() => material.retry(item.key)}
          >
            <RotateCw className="size-4" aria-hidden />
            Nochmal hochladen
          </button>
        </div>
      )}
    </li>
  );
}
