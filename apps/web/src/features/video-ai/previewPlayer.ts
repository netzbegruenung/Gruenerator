/**
 * The embedded player (the editor app in preview mode) as the page drives it.
 * The message shapes mirror `src/ki/previewMessages.ts` in the editor repo;
 * both sides ignore what they do not know, so either can be deployed first.
 *
 * The frame is loaded once per project. Another version is a message, not a
 * new `src`: a reload would flash black after every small change.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type Command =
  | { type: 'videoai:seek'; seconds: number }
  | { type: 'videoai:play' }
  | { type: 'videoai:pause' }
  | { type: 'videoai:version'; version: number };

/** The player reports 30 times a second; the page redraws at most every tenth. */
const TIME_STEP = 0.1;

export interface PreviewPlayer {
  src: string;
  /** The player is up; until then its frame is black. */
  ready: boolean;
  time: number;
  playing: boolean;
  error: string | null;
  seek: (seconds: number) => void;
  toggle: () => void;
}

/** `range`: the part that plays (an open scene); null = the whole reel. */
export function usePreviewPlayer(
  frame: React.RefObject<HTMLIFrameElement | null>,
  projectId: string,
  version: number,
  range: { start: number; end: number } | null
): PreviewPlayer {
  const [src] = useState(
    () => `/videoeditor/app/?ki=${projectId}&v=${version}&ansicht=vorschau&steuerung=aussen`
  );
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = useCallback(
    (command: Command) => {
      const target = frame.current?.contentWindow;
      target?.postMessage(command, window.location.origin);
    },
    [frame]
  );

  const live = useRef({ version, end: range?.end ?? null });
  useEffect(() => {
    live.current = { version, end: range?.end ?? null };
  });

  // Before the player is up nobody listens; its first `videoai:state` makes up
  // for the version and the place that were asked for until then.
  const early = useRef<{ seek: number | null } | null>({ seek: null });
  useEffect(() => post({ type: 'videoai:version', version }), [post, version]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data as {
        type?: unknown;
        seconds?: unknown;
        playing?: unknown;
        version?: unknown;
        message?: unknown;
      } | null;
      if (data?.type === 'videoai:time' && typeof data.seconds === 'number') {
        const seconds = data.seconds;
        const { end } = live.current;
        if (end !== null && seconds >= end) post({ type: 'videoai:pause' });
        setTime((old) => (Math.abs(old - seconds) >= TIME_STEP || seconds === 0 ? seconds : old));
      } else if (data?.type === 'videoai:state' && typeof data.playing === 'boolean') {
        setReady(true);
        setPlaying(data.playing);
        setError(null);
        if (data.version !== live.current.version) {
          post({ type: 'videoai:version', version: live.current.version });
        }
        const missed = early.current?.seek ?? null;
        early.current = null;
        if (missed !== null) post({ type: 'videoai:seek', seconds: missed });
      } else if (data?.type === 'videoai:error' && typeof data.message === 'string') {
        setError(data.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frame, post]);

  const seek = (seconds: number) => {
    setTime(seconds);
    if (early.current) early.current.seek = seconds;
    post({ type: 'videoai:seek', seconds });
  };
  const toggle = () => {
    if (playing) {
      post({ type: 'videoai:pause' });
      return;
    }
    if (range && (time < range.start || time >= range.end - 2 * TIME_STEP)) seek(range.start);
    post({ type: 'videoai:play' });
  };
  return { src, ready, time, playing, error, seek, toggle };
}
