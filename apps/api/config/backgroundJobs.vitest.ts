import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getProduct, isAllowed } from '@gruenerator/shared/products';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { JOB_NAMES, runsJob, type JobName } from './backgroundJobs.js';

import type { ProcessRole } from './env.js';

const PRODUCTS = ['gruenerator', 'greendesk'] as const;

const jobsOf = (role: ProcessRole, product: (typeof PRODUCTS)[number]): JobName[] =>
  JOB_NAMES.filter((name) => runsJob(role, getProduct(product), name));

describe('runsJob', () => {
  it.each(PRODUCTS)('role all runs what %s lists, as before the roles existed', (product) => {
    const { jobs } = getProduct(product);
    expect(jobsOf('all', product)).toEqual(JOB_NAMES.filter((name) => isAllowed(jobs, name)));
  });

  it.each(PRODUCTS)('web and jobs together run every job of %s', (product) => {
    const split = new Set([...jobsOf('web', product), ...jobsOf('jobs', product)]);
    expect([...split].sort()).toEqual([...jobsOf('all', product)].sort());
  });

  it('web keeps only the jobs bound to the memory of its own process', () => {
    expect(jobsOf('web', 'gruenerator')).toEqual([
      'memoryRecorder',
      'modelLatencyRollup',
      'docsIndexRefresh',
      'customHostRefresh',
      'researchFilterCache',
    ]);
  });

  it('runs in both roles only what each process has to do for itself', () => {
    const inJobs = new Set(jobsOf('jobs', 'gruenerator'));
    expect(jobsOf('web', 'gruenerator').filter((name) => inJobs.has(name))).toEqual([
      'memoryRecorder',
      'modelLatencyRollup',
      'docsIndexRefresh',
    ]);
  });

  it('keeps the allowlist of the product in every role', () => {
    expect(jobsOf('jobs', 'greendesk')).not.toContain('domainOrderSync');
    expect(jobsOf('web', 'greendesk')).not.toContain('customHostRefresh');
  });

  it('knows every job a product lists', () => {
    for (const product of PRODUCTS) {
      for (const name of getProduct(product).jobs ?? []) expect(JOB_NAMES).toContain(name);
    }
  });
});

describe('server.ts', () => {
  const source = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../server.ts'),
    'utf8'
  );

  it.each(JOB_NAMES)('starts %s in exactly one place', (name) => {
    expect(source.match(new RegExp(`(?:startJob\\(|\\[)'${name}',`, 'g'))).toHaveLength(1);
  });
});

describe('PROCESS_ROLE', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function loadRole(value?: string): Promise<ProcessRole> {
    vi.resetModules();
    vi.stubEnv('PROCESS_ROLE', value);
    return (await import('./env.js')).env.PROCESS_ROLE;
  }

  it('is all when unset', async () => {
    expect(await loadRole()).toBe('all');
  });

  it.each(['all', 'web', 'jobs'] as const)('accepts %s', async (role) => {
    expect(await loadRole(role)).toBe(role);
  });

  it('refuses to boot on a misspelled role', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(loadRole('worker')).rejects.toThrow('Invalid environment variables');
  });
});
