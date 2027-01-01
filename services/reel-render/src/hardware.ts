/**
 * What the worker runs on: CPU count and memory as the OS sees them, plus the
 * container limits from cgroup v2 — a container usually sees every host core
 * in `os.cpus()` while its quota allows far fewer.
 */
import { readFile } from 'node:fs/promises';
import os from 'node:os';

import { type Hardware } from './types.js';

async function readCgroup(file: string): Promise<string | null> {
  try {
    return (await readFile(`/sys/fs/cgroup/${file}`, 'utf8')).trim();
  } catch {
    return null;
  }
}

/** `cpu.max` is "<quota> <period>" or "max <period>". */
export function parseCpuMax(raw: string | null): number | null {
  if (!raw) return null;
  const [quota, period] = raw.split(/\s+/);
  if (quota === 'max' || !period) return null;
  return Math.round((Number(quota) / Number(period)) * 100) / 100;
}

export function parseMemoryMax(raw: string | null): number | null {
  if (!raw || raw === 'max') return null;
  const bytes = Number(raw);
  return Number.isFinite(bytes) ? bytes : null;
}

export async function readHardware(): Promise<Hardware> {
  return {
    cpus: os.cpus().length,
    memBytes: os.totalmem(),
    cpuQuota: parseCpuMax(await readCgroup('cpu.max')),
    memLimitBytes: parseMemoryMax(await readCgroup('memory.max')),
    gpu: 'unknown',
  };
}
