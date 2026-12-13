import { type ReactNode, useId, useRef } from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './styles.module.css';

/**
 * A media library of explainer videos: tiles with a still, the length and a
 * play button; a click opens the video large in a native <dialog> (Escape
 * closes it, focus returns to the tile). Write title and text as the tile's
 * children, not as props: the chat's docs index strips JSX tags but keeps
 * their text (scripts/generate-docs-index.mjs), so props would vanish from
 * the search corpus.
 *
 *   <VideoLibrary>
 *     <VideoTile src="/videos/x.mp4" thumb="/img/guides/videos/x.webp" duration="1:00">
 *       **Titel** Ein Satz, was man sieht. [Zum Guide](./guide.mdx)
 *     </VideoTile>
 *   </VideoLibrary>
 */
export function VideoLibrary({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.grid}>{children}</div>;
}

export function VideoTile({
  src,
  thumb,
  duration,
  children,
}: {
  src: string;
  thumb: string;
  duration: string;
  children: ReactNode;
}): ReactNode {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bodyId = useId();
  const videoUrl = useBaseUrl(src);
  const thumbUrl = useBaseUrl(thumb);

  const open = () => {
    dialogRef.current?.showModal();
    void videoRef.current?.play().catch(() => {
      // Autoplay refused: the controls are there, a click starts it.
    });
  };

  // Closing by Escape, button or backdrop stops the sound.
  const onClose = () => videoRef.current?.pause();

  return (
    <article className={styles.tile}>
      <button
        type="button"
        className={styles.thumb}
        onClick={open}
        aria-describedby={bodyId}
        aria-label={`Video abspielen, ${duration} Minuten`}
      >
        <img src={thumbUrl} alt="" loading="lazy" width={960} height={540} />
        <span className={styles.play} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="28" height="28">
            <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
          </svg>
        </span>
        <span className={styles.duration}>{duration}</span>
      </button>
      <div id={bodyId} className={styles.body}>
        {children}
      </div>
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        onClose={onClose}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
        aria-label="Video"
        aria-describedby={bodyId}
      >
        <button
          type="button"
          className={styles.close}
          onClick={() => dialogRef.current?.close()}
          aria-label="Video schließen"
        >
          ×
        </button>
        <video ref={videoRef} controls playsInline preload="none" poster={thumbUrl}>
          <source src={videoUrl} type="video/mp4" />
        </video>
      </dialog>
    </article>
  );
}
