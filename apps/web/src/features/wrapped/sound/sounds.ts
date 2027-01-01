/**
 * Sound effects for Wrapped. Mechanics ported from Bundestag Wrapped
 * (github.com/Movm/Bundestag_Wrapped, AGPL-3.0): one Web Audio context,
 * unlocked on the first press, nothing queued before it, mute remembered.
 *
 * Sources, all usable for a party tool:
 * - `start.mp3`: "appearance-effect" by The-Sacha-Rush, Freesound #472506, CC0.
 * - `wrong.mp3`: the soft "uh-oh" Bundestag Wrapped synthesised itself (AGPL-3.0).
 * - click, correct, whoosh, hover: synthesised here. Bundestag Wrapped takes
 *   these from the SND sprite, whose terms exclude political campaigning.
 * No music.
 */
import { useSyncExternalStore } from 'react';

import startUrl from './start.mp3';
import wrongUrl from './wrong.mp3';

export type SoundType = 'start' | 'whoosh' | 'correct' | 'wrong' | 'hover' | 'click';

const FILES: Partial<Record<SoundType, string>> = { start: startUrl, wrong: wrongUrl };

const VOLUME: Record<SoundType, number> = {
  start: 0.8,
  whoosh: 0.35,
  correct: 0.5,
  wrong: 1, // the file is quiet (peak −9 dBFS)
  hover: 0.12,
  click: 0.3,
};

// ── Mute (persisted; the key is F0) ─────────────────────────

const MUTE_KEY = 'gruenerator-wrapped-muted';
const muteListeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

let muted = typeof window !== 'undefined' && readMuted();

export function setMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_KEY, String(next));
  } catch {
    // Private mode: the choice holds for this page only.
  }
  muteListeners.forEach((listener) => listener());
}

export function useMuted(): boolean {
  return useSyncExternalStore(
    (listener) => {
      muteListeners.add(listener);
      return () => muteListeners.delete(listener);
    },
    () => muted,
    () => true
  );
}

// ── Audio context ───────────────────────────────────────────

let context: AudioContext | null = null;
const buffers = new Map<SoundType, AudioBuffer>();
let loading: Promise<void> | null = null;

function audioContext(): AudioContext | null {
  if (context) return context;
  if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') return null;
  context = new window.AudioContext();
  return context;
}

/** A file sound asked for while still loading plays if it arrives in time. */
const MAX_WAIT_MS = 1500;
const pending = new Map<SoundType, number>();

function loadFiles(ctx: AudioContext): Promise<void> {
  loading ??= Promise.all(
    Object.entries(FILES).map(async ([type, url]) => {
      try {
        const data = await (await fetch(url)).arrayBuffer();
        buffers.set(type as SoundType, await ctx.decodeAudioData(data));
        const deadline = pending.get(type as SoundType);
        pending.delete(type as SoundType);
        if (deadline !== undefined && performance.now() <= deadline) playSound(type as SoundType);
      } catch {
        // A sound that fails to load is skipped; Wrapped works without it.
      }
    })
  ).then(() => undefined);
  return loading;
}

/** Load and decode the files ahead of the first press; needs no user gesture. */
export function preloadSounds(): void {
  const ctx = audioContext();
  if (ctx) void loadFiles(ctx);
}

/**
 * Browsers only start audio inside a press. Resume the context on every press
 * (capture phase, so it runs before the click handler that plays the sound)
 * until it runs.
 */
if (typeof document !== 'undefined') {
  const unlock = () => {
    const ctx = audioContext();
    if (!ctx) return;
    void loadFiles(ctx);
    if (ctx.state === 'running') {
      ['pointerdown', 'keydown'].forEach((event) =>
        document.removeEventListener(event, unlock, true)
      );
    } else {
      void ctx.resume();
    }
  };
  ['pointerdown', 'keydown'].forEach((event) => document.addEventListener(event, unlock, true));
}

function hasUserActivation(): boolean {
  return (
    (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
      ?.hasBeenActive ?? true
  );
}

// ── Synthesised sounds ──────────────────────────────────────

/** A sine (or other) tone with a fast attack and an exponential tail. */
function tone(
  ctx: AudioContext,
  out: AudioNode,
  {
    freq,
    at = 0,
    length,
    type = 'sine',
  }: { freq: number; at?: number; length: number; type?: OscillatorType }
) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(1, start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(env).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/** Band-passed noise sweeping upward: the slide change. */
function whoosh(ctx: AudioContext, out: AudioNode) {
  const length = 0.32;
  const start = ctx.currentTime;
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(500, start);
  filter.frequency.exponentialRampToValueAtTime(3200, start + length);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(1, start + 0.08);
  env.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(filter).connect(env).connect(out);
  source.start(start);
}

const SYNTH: Partial<Record<SoundType, (ctx: AudioContext, out: AudioNode) => void>> = {
  whoosh,
  // Two rising notes, E5 then B5: the "ding-ding" of a right answer.
  correct: (ctx, out) => {
    tone(ctx, out, { freq: 659.25, length: 0.18, type: 'triangle' });
    tone(ctx, out, { freq: 987.77, at: 0.1, length: 0.45, type: 'triangle' });
  },
  hover: (ctx, out) => tone(ctx, out, { freq: 1760, length: 0.04 }),
  click: (ctx, out) => tone(ctx, out, { freq: 880, length: 0.06, type: 'triangle' }),
};

/**
 * Play a sound effect. Fire-and-forget: muted, before the first press, or not
 * yet loaded skip the sound; a file still loading plays if it arrives within
 * 1.5 s, later it would no longer match the action.
 */
export function playSound(type: SoundType): void {
  if (muted || typeof window === 'undefined' || !hasUserActivation()) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume();
  const gain = ctx.createGain();
  gain.gain.value = VOLUME[type];
  gain.connect(ctx.destination);

  const synth = SYNTH[type];
  if (synth) {
    synth(ctx, gain);
    return;
  }
  const buffer = buffers.get(type);
  if (!buffer) {
    pending.set(type, performance.now() + MAX_WAIT_MS);
    void loadFiles(ctx);
    return;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  source.start();
}
