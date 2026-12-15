import { cn } from '@gruenerator/ui';
import { useEffect, useRef, useState } from 'react';
import { HiPause, HiPlay } from 'react-icons/hi2';
import { PiFilmSlate, PiMusicNotes, PiTextT } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { SECTION_LINK } from './arbeitenGrid';
import { ArbeitenSection } from './ArbeitenSections';
import { PromoCard } from './PromoCard';

import { getToolTheme } from '@/config/toolTheme';
import { useAuthStore } from '@/stores/authStore';

/** The Network Information API (Chromium only; Safari and Firefox leave it out). */
type NetworkInfo = { saveData?: boolean; effectiveType?: string };

/**
 * Whether a looping film is worth its bytes here: not with reduced motion, not with
 * data saver on, not on a 2G connection. Without network information (Safari) the
 * still stays until the film can play.
 */
function filmWanted(): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const connection = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  if (connection?.saveData) return false;
  return !['slow-2g', '2g'].includes(connection?.effectiveType ?? '');
}

/**
 * Plays a muted loop while at least half of it is on screen, if `filmWanted` and
 * the app's own „Animationen reduzieren" is off. Once the person pauses it, it
 * stays paused (WCAG 2.2.2).
 */
function useAutoplayInView() {
  const ref = useRef<HTMLVideoElement>(null);
  const reduceMotion = useAuthStore((st) => st.user?.reduce_motion ?? false);
  const [playing, setPlaying] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);
  const pausedByUserRef = useRef(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || reduceMotion || !filmWanted()) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !pausedByUserRef.current) void video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.5 }
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [reduceMotion]);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    const pause = !video.paused;
    pausedByUserRef.current = pause;
    setPausedByUser(pause);
    if (pause) video.pause();
    else void video.play().catch(() => {});
  };

  return {
    ref,
    // Only offer the control once there is motion to stop.
    showControl: playing || pausedByUser,
    playing,
    toggle,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
  };
}

/**
 * The Sharepic launch film in a phone. A 360 px cut without sound (235 KB, the
 * original is 1.5 MB): the phone is 118 px wide. `preload="none"`: nothing loads
 * until the film starts; until then, and when it never does, the poster shows.
 */
export function SharepicPhone() {
  const { ref, showControl, playing, toggle, onPlay, onPause } = useAutoplayInView();
  return (
    <div className="relative shrink-0">
      <div
        aria-hidden
        className="aspect-[9/16] w-[118px] shrink-0 rotate-2 rounded-[22px] bg-[#111] p-1 shadow-[0_18px_34px_-14px_rgba(0,0,0,0.35)] transition-transform duration-300 ease-out hover:-translate-y-2 hover:rotate-0 motion-reduce:transition-none"
      >
        <video
          ref={ref}
          src="/videos/sharepic-launch-hochkant-klein.mp4"
          poster="/videos/sharepic-launch-hochkant-klein-poster.webp"
          muted
          loop
          playsInline
          preload="none"
          onPlay={onPlay}
          onPause={onPause}
          className="size-full rounded-[18px] object-cover"
        />
      </div>
      {showControl && (
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Film anhalten' : 'Film abspielen'}
          className="absolute -right-2 -bottom-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-white text-grey-800 shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:bg-grey-800 dark:text-grey-100"
        >
          {playing ? <HiPause aria-hidden="true" /> : <HiPlay aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

// Clips per track as [start, width] in percent of the timeline, as in VideoEditorBetaDialog.
const TRACKS = [
  {
    kind: 'video',
    icon: PiFilmSlate,
    clips: [
      [0, 34],
      [36, 26],
      [64, 36],
    ],
    tone: 'bg-primary-500',
  },
  {
    kind: 'text',
    icon: PiTextT,
    clips: [
      [8, 22],
      [44, 30],
    ],
    tone: 'bg-secondary-400',
  },
  {
    kind: 'audio',
    icon: PiMusicNotes,
    clips: [[0, 100]],
    tone: 'bg-primary-300 dark:bg-primary-700',
  },
] as const;

/** A drawn editor: the preview over three tracks; the playhead runs across on hover. */
function EditorMock() {
  return (
    <div
      aria-hidden
      className="group/editor flex w-full max-w-[232px] shrink-0 flex-col gap-2 rounded-xl bg-white p-2.5 shadow-[0_18px_34px_-14px_rgba(0,0,0,0.35)] ring-1 ring-black/5 dark:bg-grey-900 dark:ring-white/10"
    >
      <div className="relative aspect-video overflow-hidden rounded-lg">
        <img
          src="/arbeiten-previews/video.webp"
          alt=""
          loading="lazy"
          className="size-full object-cover dark:brightness-[.8]"
        />
        <span className="absolute inset-0 m-auto flex size-10 items-center justify-center rounded-full bg-white/90 text-grey-900 shadow-md">
          <HiPlay className="ml-0.5 size-5" />
        </span>
      </div>
      <div className="relative flex flex-col gap-1.5">
        {TRACKS.map((track) => (
          <div key={track.kind} className="flex items-center gap-1.5">
            <track.icon className="size-3.5 shrink-0 text-grey-500" />
            <div className="relative h-4 flex-1 rounded bg-grey-100 dark:bg-grey-800">
              {track.clips.map(([left, width]) => (
                <span
                  key={left}
                  className={cn('absolute inset-y-0.5 rounded-sm', track.tone)}
                  style={{ left: `${left}%`, width: `${width}%` }}
                />
              ))}
            </div>
          </div>
        ))}
        {/* The playhead; the track icons take 1.25rem on the left. */}
        <div className="pointer-events-none absolute inset-y-0 right-0 left-5">
          <span className="absolute inset-y-0 left-[18%] w-0.5 rounded-full bg-grey-900 transition-[left] duration-[1600ms] ease-linear group-hover/editor:left-[96%] motion-reduce:transition-none dark:bg-white" />
        </div>
      </div>
    </div>
  );
}

const OFFICE_SHEET =
  'rounded-lg bg-white shadow-[0_14px_28px_-12px_rgba(0,0,0,0.35)] dark:bg-grey-900';
const OFFICE_LINE = 'block h-1.5 rounded-full bg-grey-200 dark:bg-grey-700';

function OfficePicture() {
  return (
    <div aria-hidden className="relative h-[156px] w-[150px]">
      <span className={cn(OFFICE_SHEET, 'absolute top-3 left-0 h-36 w-28 -rotate-8 opacity-90')} />
      <span
        className={cn(
          OFFICE_SHEET,
          'absolute top-0 right-0 flex h-[152px] w-[120px] rotate-3 flex-col gap-2 px-3 py-3.5'
        )}
      >
        <span
          className={cn('block h-2 w-3/4 rounded-full bg-current', getToolTheme('docs')?.icon)}
        />
        <span className={OFFICE_LINE} />
        <span className={OFFICE_LINE} />
        <span className={cn(OFFICE_LINE, 'w-4/5')} />
        <span className={cn(OFFICE_LINE, 'mt-1.5')} />
        <span className={cn(OFFICE_LINE, 'w-3/5')} />
      </span>
    </div>
  );
}

export function StudioSection() {
  return (
    <ArbeitenSection
      title="Gestalte grüne Inhalte"
      action={
        <Link to="/workplace" className={SECTION_LINK}>
          Zum Studio
        </Link>
      }
    >
      <div className="dashboard-surface dashboard-neutral grid grid-cols-1 gap-4 md:grid-cols-3">
        <PromoCard
          title="Sharepics im Chat"
          text="Thema nennen, Entwürfe bekommen und im Editor anpassen."
          picture={<SharepicPhone />}
          theme="canvas-ki"
        />
        <PromoCard
          title="Dein Office"
          text="Dokumente, Tabellen, Präsentationen und Boards gemeinsam bearbeiten."
          picture={<OfficePicture />}
          theme="docs"
          action={
            <Link to="/workplace" className={SECTION_LINK}>
              Zum Workplace
            </Link>
          }
        />
        <PromoCard
          title="Video-Editor"
          badge="Neu"
          text="Reels schneiden, mit Text und Musik. Direkt im Browser."
          picture={<EditorMock />}
          theme="studio-videoeditor"
        />
      </div>
    </ArbeitenSection>
  );
}
