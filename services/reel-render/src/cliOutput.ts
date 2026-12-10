/**
 * Reads the HyperFrames CLI output: the machine progress events
 * (`@hf-progress {...}`) and the one-line phase summary printed after a render
 * (`… compile 2.2s · extract 1m 22.5s · capture 8m 3.9s · …`).
 */
import { PHASES, type Phase, type PhaseTiming } from './types.js';

const PROGRESS_PREFIX = '@hf-progress ';

export function parseProgressLine(line: string): number | null {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  try {
    const event = JSON.parse(line.slice(PROGRESS_PREFIX.length)) as { pct?: unknown };
    return typeof event.pct === 'number' ? event.pct : null;
  } catch {
    return null;
  }
}

/** `<phase> [(…)] [<m>m] <s>s` — the parenthesis is the CLI's "(during capture)" note. */
const PHASE_RE = /^([a-z]+)(?:\s+\([^)]*\))?\s+(?:(\d+)m\s+)?(\d+(?:\.\d+)?)s$/;

function isPhase(name: string): name is Phase {
  return (PHASES as readonly string[]).includes(name);
}

export function parsePhaseSummary(line: string): PhaseTiming[] {
  const timings: PhaseTiming[] = [];
  for (const part of line.split(' · ')) {
    const match = PHASE_RE.exec(part.trim());
    if (!match || !isPhase(match[1])) continue;
    const seconds = Number(match[2] ?? 0) * 60 + Number(match[3]);
    timings.push({ phase: match[1], seconds: Math.round(seconds * 10) / 10 });
  }
  return timings;
}

export function parseGpu(line: string): 'hardware' | 'software' | null {
  const match = / · ([a-z]+) gpu · /.exec(line);
  if (!match) return null;
  return match[1] === 'software' ? 'software' : 'hardware';
}
