import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './styles.module.css';

export type Video = {
  title: string;
  /** Length as shown on the tile, e.g. „1:19“. */
  duration: string;
  src: string;
  /** Still shown in the player until the video starts. */
  poster?: string;
  /** The written guide the title links to. */
  to: string;
  Drawing: () => ReactNode;
};

/**
 * Explainer videos in one row that scrolls sideways: by swipe, with the two
 * arrow buttons or by tabbing through the tiles.
 */
export function VideoRow({
  videos,
  heading,
  headingId,
}: {
  videos: Video[];
  heading: ReactNode;
  headingId: string;
}): ReactNode {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const updateEdge = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const start = row.scrollLeft <= 2;
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
    setEdge((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(updateEdge);
    observer.observe(row);
    return () => observer.disconnect();
  }, [updateEdge]);

  const move = (direction: 1 | -1) => {
    const row = rowRef.current;
    const [first, second] = row?.children ?? [];
    if (!row || !(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({
      left: direction * (second.offsetLeft - first.offsetLeft),
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  // aria-disabled instead of disabled: at the end of the row the button would
  // otherwise lose the keyboard focus.
  const arrow = (direction: 1 | -1, label: string, atEdge: boolean, path: string) => (
    <button
      type="button"
      className={styles.arrow}
      aria-label={label}
      aria-disabled={atEdge}
      onClick={() => {
        if (!atEdge) move(direction);
      }}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );

  return (
    <section aria-labelledby={headingId}>
      <div className={styles.head}>
        {heading}
        <div className={styles.arrows}>
          {arrow(-1, 'Vorherige Videos', edge.start, 'M15 5l-7 7 7 7')}
          {arrow(1, 'Weitere Videos', edge.end, 'M9 5l7 7-7 7')}
        </div>
      </div>
      <div
        ref={rowRef}
        className={styles.row}
        role="group"
        aria-labelledby={headingId}
        onScroll={updateEdge}
      >
        {videos.map((video) => (
          <VideoTile key={video.src} {...video} />
        ))}
      </div>
    </section>
  );
}

/**
 * The picture opens the video large in a native <dialog> (Escape closes it,
 * focus returns to the tile); the title below leads to the written guide.
 */
function VideoTile({ title, duration, src, poster, to, Drawing }: Video): ReactNode {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const titleId = useId();
  const videoUrl = useBaseUrl(src);
  const posterUrl = useBaseUrl(poster);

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
        className={styles.cover}
        onClick={open}
        aria-label={`Video abspielen: ${title}, ${duration} Minuten`}
      >
        <Drawing />
        <span className={styles.play} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26">
            <path
              d="M9 6.2v11.6l9.2-5.8z"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className={styles.duration}>{duration}</span>
      </button>
      <h3 id={titleId} className={styles.title}>
        <Link to={to}>{title}</Link>
      </h3>
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        onClose={onClose}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
        aria-labelledby={titleId}
      >
        <button
          type="button"
          className={styles.close}
          onClick={() => dialogRef.current?.close()}
          aria-label="Video schließen"
        >
          ×
        </button>
        <video
          ref={videoRef}
          controls
          playsInline
          preload="none"
          poster={poster ? posterUrl : undefined}
        >
          <source src={videoUrl} type="video/mp4" />
        </video>
        <p className={styles.note}>
          Mit eingeblendeten Untertiteln. Die Stimme ist mit Grünerator Voice KI-generiert.
        </p>
      </dialog>
    </article>
  );
}
