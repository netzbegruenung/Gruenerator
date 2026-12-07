/**
 * Runs one benchmark: renders the bundled test composition with the
 * HyperFrames CLI, streams progress into the job and reads the phase summary.
 * The rendered file is only a by-product and is deleted afterwards.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { parseGpu, parsePhaseSummary, parseProgressLine } from './cliOutput.js';
import { type BenchmarkJob, type Hardware } from './types.js';

import type { Readable } from 'node:stream';

interface ChildLike {
  stdout: Readable;
  stderr: Readable;
  on(event: 'close', listener: (code: number | null) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

export interface RunJobDeps {
  spawn: (cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv }) => ChildLike;
  save: (job: BenchmarkJob) => Promise<void>;
  readHardware: () => Promise<Hardware>;
  /** Path of the `hyperframes` CLI entry script (main.ts runs it with node). */
  cliPath: string;
  /** Directory holding the test composition (`index.html` + `assets/`). */
  fixtureDir: string;
}

const STDERR_LINES = 20;
const SAVE_INTERVAL_MS = 1000;

/** No data to HeyGen, no update checks, no installs at render time. */
const CLI_ENV = {
  HYPERFRAMES_NO_TELEMETRY: '1',
  DO_NOT_TRACK: '1',
  HYPERFRAMES_NO_UPDATE_CHECK: '1',
  HYPERFRAMES_NO_AUTO_INSTALL: '1',
  HYPERFRAMES_NO_OPTIONAL_INSTALL: '1',
} as const;

export async function runJob(queued: BenchmarkJob, deps: RunJobDeps): Promise<BenchmarkJob> {
  const started = Date.now();
  let job: BenchmarkJob = {
    ...queued,
    status: 'running',
    startedAt: new Date(started).toISOString(),
    hardware: await deps.readHardware(),
  };
  await deps.save(job);

  const outDir = await mkdtemp(join(tmpdir(), 'reel-render-'));
  try {
    const args = [
      'render',
      '--format=mp4',
      '--quality=draft',
      '--no-wait',
      `--end=${job.durationSeconds}`,
      `--workers=${job.workers}`,
      '-o',
      join(outDir, 'out.mp4'),
      deps.fixtureDir,
    ];
    const child = deps.spawn(deps.cliPath, args, { env: { ...process.env, ...CLI_ENV } });

    const stderrTail: string[] = [];
    let lastSave = 0;
    let pending: Promise<void> = Promise.resolve();

    const stdoutDone = (async () => {
      for await (const line of createInterface({ input: child.stdout })) {
        const pct = parseProgressLine(line);
        if (pct !== null) {
          job = { ...job, progressPct: Math.min(99, pct) };
          if (Date.now() - lastSave >= SAVE_INTERVAL_MS) {
            lastSave = Date.now();
            const snapshot = job;
            // A lost progress write must not reject the chain: nothing awaits
            // it before the render ends, and an unhandled rejection kills the worker.
            pending = pending
              .then(() => deps.save(snapshot))
              .catch((err: unknown) => console.error('[reel-render] progress save failed', err));
          }
          continue;
        }
        const phases = parsePhaseSummary(line);
        if (phases.length > 0) job = { ...job, phases };
        const gpu = parseGpu(line);
        if (gpu && job.hardware) job = { ...job, hardware: { ...job.hardware, gpu } };
      }
    })();
    const stderrDone = (async () => {
      for await (const line of createInterface({ input: child.stderr })) {
        stderrTail.push(line);
        if (stderrTail.length > STDERR_LINES) stderrTail.shift();
      }
    })();
    // A CLI that cannot be started emits 'error' (unhandled, it would take the
    // whole worker down) and may or may not emit 'close' afterwards.
    const outcome = await new Promise<{ code: number | null; spawnError: Error | null }>(
      (resolve) => {
        child.on('close', (code) => resolve({ code, spawnError: null }));
        child.on('error', (spawnError) => resolve({ code: null, spawnError }));
      }
    );
    const { code, spawnError } = outcome;
    await Promise.all([stdoutDone, stderrDone, pending]);

    const finished = Date.now();
    job = {
      ...job,
      totalSeconds: Math.round((finished - started) / 100) / 10,
      finishedAt: new Date(finished).toISOString(),
      ...(code === 0
        ? { status: 'completed' as const, progressPct: 100 }
        : {
            status: 'failed' as const,
            error:
              spawnError?.message ??
              (stderrTail.join('\n') || `hyperframes render endete mit Code ${code}.`),
          }),
    };
    return job;
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
