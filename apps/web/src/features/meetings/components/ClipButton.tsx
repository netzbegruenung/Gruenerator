import { ApiError, getGlobalApiClient } from '@gruenerator/shared/api';
import { cn, toast } from '@gruenerator/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PiPlayFill, PiStopFill } from 'react-icons/pi';

const GONE = 'Die Aufnahme ist gelöscht. Hören kannst du sie nicht mehr.';
const FAILED = 'Die Stelle lässt sich gerade nicht abspielen. Bitte versuch es noch einmal.';

/** Only one place is heard at a time. */
let stopLast: () => void = () => {};

const statusOf = (error: unknown): number | undefined =>
  error instanceof ApiError
    ? error.status
    : (error as { response?: { status?: number } } | null)?.response?.status;

/** Plays a few seconds of the recording. */
export function ClipButton({
  meetingId,
  from,
  to,
  label,
  children,
  className,
}: {
  meetingId: string;
  /** Seconds in the recording. */
  from: number;
  to: number;
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);

  const play = async () => {
    stopLast();
    let audio: HTMLAudioElement | null = null;
    let url: string | null = null;
    const request = new AbortController();
    const stop = () => {
      request.abort();
      audio?.pause();
      if (url) URL.revokeObjectURL(url);
      url = null;
      setIsPlaying(false);
    };
    stopRef.current = stop;
    stopLast = stop;
    setIsPlaying(true);
    try {
      const { data } = await getGlobalApiClient().get<Blob>(`/meetings/${meetingId}/audio`, {
        params: { from, to },
        responseType: 'blob',
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      url = URL.createObjectURL(data);
      audio = new Audio(url);
      audio.onended = stop;
      await audio.play();
    } catch (error) {
      if (request.signal.aborted) return;
      stop();
      toast.error(statusOf(error) === 404 ? GONE : FAILED);
    }
  };

  return (
    <button
      type="button"
      aria-label={isPlaying ? 'Anhalten' : label}
      onClick={() => {
        if (isPlaying) stopRef.current();
        else void play();
      }}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center gap-2 border-none bg-transparent font-[inherit] text-base font-bold text-primary-700 hover:underline dark:text-primary-200',
        className
      )}
    >
      {isPlaying ? (
        <PiStopFill aria-hidden className="size-4" />
      ) : (
        <PiPlayFill aria-hidden className="size-4" />
      )}
      {children}
    </button>
  );
}
