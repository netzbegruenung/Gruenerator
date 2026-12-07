import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

import { renderBenchmarkJobSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { type RunJobDeps, runJob } from './runJob.js';
import { type BenchmarkJob } from './types.js';

const SUMMARY =
  'screenshot capture · software gpu · compile 2.2s · extract 1m 22.5s · audio 4.6s · probe 0.4s · setup 4.6s · capture 8m 3.9s · encode (during capture) 8m 3.9s · assemble 0.7s';

function queuedJob(overrides: Partial<BenchmarkJob> = {}): BenchmarkJob {
  return {
    id: '6b0f5c3e-1d2a-4b8e-9c1f-2a3b4c5d6e7f',
    status: 'queued',
    durationSeconds: 15,
    workers: 4,
    progressPct: 0,
    phases: [],
    totalSeconds: null,
    hardware: null,
    error: null,
    createdAt: '2026-12-07T11:00:00.000Z',
    startedAt: null,
    finishedAt: null,
    ...overrides,
  };
}

/** Ein Prozess-Ersatz, der die gegebenen Zeilen ausgibt und mit `code` endet. */
function fakeSpawn(stdout: string[], stderr: string[], code: number) {
  const calls: { cmd: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
  const spawn: RunJobDeps['spawn'] = (cmd, args, opts) => {
    calls.push({ cmd, args, env: opts.env });
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
    });
    setImmediate(() => {
      for (const line of stdout) child.stdout.write(`${line}\n`);
      for (const line of stderr) child.stderr.write(`${line}\n`);
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => child.emit('close', code));
    });
    return child;
  };
  return { spawn, calls };
}

function deps(spawn: RunJobDeps['spawn']): RunJobDeps & { saved: BenchmarkJob[] } {
  const saved: BenchmarkJob[] = [];
  return {
    saved,
    spawn,
    save: async (job) => {
      saved.push(job);
    },
    readHardware: async () => ({
      cpus: 2,
      memBytes: 4e9,
      cpuQuota: null,
      memLimitBytes: null,
      gpu: 'unknown',
    }),
    cliPath: '/opt/hyperframes',
    fixtureDir: '/opt/fixture',
  };
}

describe('runJob', () => {
  it('completes with phases, gpu and 100 % on exit 0', async () => {
    const { spawn } = fakeSpawn(
      ['@hf-progress {"code":"capture","pct":40}', SUMMARY, 'rendered in 9m 35.4s'],
      [],
      0
    );
    const d = deps(spawn);
    const job = await runJob(queuedJob(), d);

    expect(job.status).toBe('completed');
    expect(job.progressPct).toBe(100);
    expect(job.phases).toContainEqual({ phase: 'capture', seconds: 483.9 });
    expect(job.hardware?.gpu).toBe('software');
    expect(job.totalSeconds).not.toBeNull();
    expect(d.saved[0].status).toBe('running');
    expect(renderBenchmarkJobSchema.safeParse(job).success).toBe(true);
  });

  it('fails with the last stderr lines on a non-zero exit', async () => {
    const stderr = Array.from({ length: 30 }, (_, i) => `err ${i}`);
    const { spawn } = fakeSpawn([], stderr, 1);
    const job = await runJob(queuedJob(), deps(spawn));

    expect(job.status).toBe('failed');
    expect(job.error).toContain('err 29');
    expect(job.error).not.toContain('err 9\n');
    expect(job.error?.split('\n')).toHaveLength(20);
  });

  it('fails the job instead of crashing when the cli cannot be started', async () => {
    const spawn: RunJobDeps['spawn'] = () => {
      const child = Object.assign(new EventEmitter(), {
        stdout: new PassThrough(),
        stderr: new PassThrough(),
      });
      setImmediate(() => {
        child.emit(
          'error',
          Object.assign(new Error('spawn hyperframes ENOENT'), { code: 'ENOENT' })
        );
        child.stdout.end();
        child.stderr.end();
        setImmediate(() => child.emit('close', -2));
      });
      return child;
    };
    const job = await runJob(queuedJob(), deps(spawn));

    expect(job.status).toBe('failed');
    expect(job.error).toContain('ENOENT');
  });

  it('survives a failed progress write', async () => {
    const { spawn } = fakeSpawn(['@hf-progress {"code":"capture","pct":40}', SUMMARY], [], 0);
    const d = deps(spawn);
    let calls = 0;
    d.save = async () => {
      calls += 1;
      if (calls > 1) throw new Error('redis down');
    };
    const job = await runJob(queuedJob(), d);

    expect(job.status).toBe('completed');
  });

  it('passes length and workers to the cli and switches telemetry off', async () => {
    const { spawn, calls } = fakeSpawn([], [], 0);
    await runJob(queuedJob({ durationSeconds: 15, workers: 4 }), deps(spawn));

    const { args, env } = calls[0];
    expect(args).toContain('--end=15');
    expect(args).toContain('--workers=4');
    expect(args).not.toContain('--docker');
    expect(env.HYPERFRAMES_NO_TELEMETRY).toBe('1');
    expect(env.DO_NOT_TRACK).toBe('1');
  });
});
