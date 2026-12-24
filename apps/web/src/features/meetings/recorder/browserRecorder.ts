/**
 * Records the microphone in the browser. One recording at a time; it goes on
 * when the page is left. Nothing here starts by itself.
 */
import { toast } from '@gruenerator/ui';
import { create } from 'zustand';

import { KEPT_MS, recordingStore, type StoredRecording } from './recordingStore';

const CHUNK_MS = 5000;
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4'];

const REFUSED =
  'Dein Browser darf nicht auf das Mikrofon zugreifen. Erlaube es in den Einstellungen des Browsers und versuch es noch einmal.';
const NO_MICROPHONE = 'Es wurde kein Mikrofon gefunden.';
const NOT_POSSIBLE = 'Dieser Browser kann nicht aufnehmen. Lade stattdessen eine Aufnahme hoch.';
const NOT_SAVED =
  'Die Aufnahme lässt sich in diesem Browser nicht speichern. Vielleicht ist kein Platz mehr frei oder du nutzt ein privates Fenster.';
const DISCONNECTED = 'Das Mikrofon wurde getrennt. Die Aufnahme bis dahin ist gesichert.';
const ENDED =
  'Der Browser hat die Aufnahme beendet. Was bis dahin aufgenommen wurde, ist gesichert.';
const FULL = 'Der Speicherplatz reicht nicht mehr. Die Aufnahme bis dahin ist gesichert.';

interface BrowserRecorder {
  phase: 'idle' | 'starting' | 'recording';
  id: string | null;
  seconds: number;
  /** Why the last start did not work. */
  error: string | null;
  start: (userId: string) => Promise<void>;
  /** Null when nothing ran or it was discarded meanwhile. */
  stop: () => Promise<StoredRecording | null>;
  discard: () => Promise<void>;
}

interface Running {
  recording: StoredRecording;
  media: MediaRecorder;
  stream: MediaStream;
  beganAt: number;
  timer: ReturnType<typeof setInterval>;
  /** Pieces are stored one after the other. */
  saving: Promise<void>;
  stopped: Promise<void>;
  releaseLock: () => void;
}

/** Outside the store: none of it can be rendered. */
let running: Running | null = null;
/** Released by this tab; the browser may still list their lock for a moment. */
const ended = new Set<string>();
/** Counts up on every sign-out, so a start still waiting for the permission gives up. */
let session = 0;

const lockName = (id: string) => `gruenerator-meeting-${id}`;

/** Held while this tab records, so another tab does not offer the recording as unfinished. */
function holdLock(id: string): () => void {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks?.request(lockName(id), () => held);
  return release;
}

/** Keeps the screen on: phones stop the microphone once it locks. Hidden pages lose it. */
let screenLock: WakeLockSentinel | null = null;
const keepScreenOn = () => {
  if (!running || document.visibilityState !== 'visible') return;
  navigator.wakeLock?.request('screen').then(
    (lock) => {
      if (running) screenLock = lock;
      else void lock.release();
    },
    () => {}
  );
};

const secondsOf = ({ beganAt }: Running) => (performance.now() - beganAt) / 1000;

const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

function startError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return REFUSED;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return NO_MICROPHONE;
  return NOT_POSSIBLE;
}

const turnOff = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

export const useBrowserRecorder = create<BrowserRecorder>()((set, get) => {
  /** Turns the microphone off; resolves once the last piece is stored. */
  const end = async (): Promise<StoredRecording | null> => {
    const current = running;
    if (!current) return null;
    running = null;
    clearInterval(current.timer);
    window.removeEventListener('beforeunload', warnBeforeLeaving);
    document.removeEventListener('visibilitychange', keepScreenOn);
    void screenLock?.release();
    screenLock = null;
    if (current.media.state !== 'inactive') current.media.stop();
    turnOff(current.stream);
    await current.stopped;
    await current.saving;
    ended.add(current.recording.id);
    current.releaseLock();
    set({ phase: 'idle', id: null, seconds: 0 });
    return current.recording;
  };

  const endWith = (message: string) => {
    if (!running) return;
    void end().then(() => toast.error(message, { duration: Infinity }));
  };

  return {
    phase: 'idle',
    id: null,
    seconds: 0,
    error: null,

    start: async (userId) => {
      if (get().phase !== 'idle') return;
      const mySession = session;
      const mimeType =
        typeof MediaRecorder === 'undefined'
          ? undefined
          : MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
        set({ error: NOT_POSSIBLE });
        return;
      }
      set({ phase: 'starting', error: null });

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (error) {
        set({ phase: 'idle', error: startError(error) });
        return;
      }
      const recording: StoredRecording = {
        id: crypto.randomUUID(),
        userId,
        startedAt: Math.floor(Date.now() / 1000),
        seconds: 0,
        mimeType: mimeType.split(';')[0] ?? mimeType,
      };
      try {
        if (session === mySession) await recordingStore.create(recording);
      } catch {
        turnOff(stream);
        set({ phase: 'idle', error: NOT_SAVED });
        return;
      }
      if (session !== mySession) {
        turnOff(stream);
        await recordingStore.remove(recording.id);
        set({ phase: 'idle' });
        return;
      }

      let media: MediaRecorder;
      try {
        media = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
        media.start(CHUNK_MS);
      } catch {
        turnOff(stream);
        await recordingStore.remove(recording.id);
        set({ phase: 'idle', error: NOT_POSSIBLE });
        return;
      }
      const current: Running = {
        recording,
        media,
        stream,
        beganAt: performance.now(),
        timer: setInterval(() => set({ seconds: Math.floor(secondsOf(current)) }), 500),
        saving: Promise.resolve(),
        stopped: new Promise((resolve) => {
          media.onstop = () => {
            resolve();
            if (running === current) endWith(ENDED);
          };
        }),
        releaseLock: holdLock(recording.id),
      };
      let index = 0;
      media.ondataavailable = ({ data }) => {
        if (data.size === 0) return;
        const at = index++;
        const seconds = secondsOf(current);
        current.saving = current.saving.then(async () => {
          try {
            if (await recordingStore.append(recording.id, at, data, seconds)) {
              recording.seconds = seconds;
            } else if (running === current) {
              void end();
            }
          } catch {
            endWith(FULL);
          }
        });
      };
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => endWith(DISCONNECTED);
      });
      running = current;
      window.addEventListener('beforeunload', warnBeforeLeaving);
      document.addEventListener('visibilitychange', keepScreenOn);
      keepScreenOn();
      set({ phase: 'recording', id: recording.id, seconds: 0 });
    },

    stop: end,

    discard: async () => {
      const recording = await end();
      if (recording) await recordingStore.remove(recording.id);
    },
  };
});

/** Recordings of this account nobody evaluated yet, without one that is still running. */
export async function listBrowserRecordings(userId: string): Promise<StoredRecording[]> {
  const all = await recordingStore.list();
  const expired = all.filter(({ startedAt }) => Date.now() - startedAt * 1000 > KEPT_MS);
  for (const { id } of expired) await recordingStore.remove(id);
  const locks = (await navigator.locks?.query())?.held ?? [];
  const live = new Set(locks.map(({ name }) => name));
  return all.filter(
    (recording) =>
      recording.userId === userId &&
      !expired.includes(recording) &&
      (ended.has(recording.id) || !live.has(lockName(recording.id))) &&
      running?.recording.id !== recording.id
  );
}

/** On sign-out: turns the microphone off and deletes every recording in this browser. */
export async function clearBrowserRecordings(): Promise<void> {
  session += 1;
  if (typeof indexedDB === 'undefined') return;
  await useBrowserRecorder.getState().stop();
  await recordingStore.clear();
}
