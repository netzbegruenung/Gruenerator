import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  isBehind,
  isCandidateTitle,
  loadImageFilters,
  neededImages,
  newlyLive,
  readDeployed,
  type ImageFilters,
} from './deployedPrs.js';
import { type Deployed, type MergedPr } from './schemas.js';

const [c1, c2, c3, c4] = ['1', '2', '3', '4'].map((n) => n.repeat(40));
const history = [c1, c2, c3, c4];
const isAncestor = (ancestor: string, descendant: string): boolean =>
  history.indexOf(ancestor) <= history.indexOf(descendant);

const at = (web: string, api: string): Deployed => ({ web, api });

function pr(files: string[], mergeSha = c2): MergedPr {
  return { number: 7, title: 'feat: x', body: '', mergeSha, files };
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('newlyLive', () => {
  let filters: ImageFilters;
  beforeAll(async () => {
    filters = await loadImageFilters(
      [
        '          filters: |',
        '            web:',
        "              - 'apps/web/**'",
        "              - 'packages/shared/**'",
        '            api:',
        "              - 'apps/api/**'",
        "              - 'packages/shared/**'",
      ].join('\n')
    );
  });

  const both = pr(['apps/web/src/a.tsx', 'apps/api/b.ts']);

  it('waits until everything a PR touches is live', () => {
    expect(newlyLive([both], at(c1, c1), at(c3, c1), filters, isAncestor)).toEqual([]);
  });

  it('lists that PR when the api follows', () => {
    expect(newlyLive([both], at(c3, c1), at(c3, c3), filters, isAncestor)).toEqual([both]);
  });

  it('does not list it again on the next run', () => {
    expect(newlyLive([both], at(c3, c3), at(c4, c4), filters, isAncestor)).toEqual([]);
  });

  it('needs only the web image for a web PR', () => {
    const webOnly = pr(['apps/web/src/a.tsx']);
    expect(newlyLive([webOnly], at(c1, c1), at(c3, c1), filters, isAncestor)).toEqual([webOnly]);
  });

  it('returns nothing for an unchanged deploy', () => {
    expect(newlyLive([both], at(c3, c3), at(c3, c3), filters, isAncestor)).toEqual([]);
  });

  it('ignores PRs that touch neither image', () => {
    const files = ['apps/mobile/x.tsx', 'documentation/y.md'];
    expect(neededImages(files, filters)).toEqual([]);
    expect(newlyLive([pr(files)], at(c1, c1), at(c3, c3), filters, isAncestor)).toEqual([]);
  });

  it('counts a shared package for both images', () => {
    expect(neededImages(['packages/shared/src/x.ts'], filters)).toEqual(['web', 'api']);
  });
});

describe('isCandidateTitle', () => {
  it.each([
    'feat(chat): x',
    'feat!: x',
    'fix: x',
    'perf: x',
    'Move website configuration into the editor',
  ])('keeps %s', (title) => expect(isCandidateTitle(title)).toBe(true));

  it.each([
    'chore: x',
    'test(web): x',
    'ci: x',
    'build(deps): x',
    'refactor: x',
    'refactor(api)!: x',
    'docs: x',
    'style: x',
  ])('leaves out %s', (title) => expect(isCandidateTitle(title)).toBe(false));
});

describe('isBehind', () => {
  it('detects a rollback of one image', () => {
    expect(isBehind(at(c1, c3), at(c2, c3), isAncestor)).toBe(true);
  });

  it('accepts an unchanged and a newer deploy', () => {
    expect(isBehind(at(c2, c3), at(c2, c3), isAncestor)).toBe(false);
    expect(isBehind(at(c3, c3), at(c2, c3), isAncestor)).toBe(false);
  });
});

describe('readDeployed', () => {
  it('reads both commits', async () => {
    const deployed = await readDeployed((url) =>
      Promise.resolve({ commit: url.endsWith('/version.json') ? c1 : c2 })
    );
    expect(deployed).toEqual(at(c1, c2));
  });

  it('rejects the app shell as a version', async () => {
    await expect(readDeployed(() => Promise.resolve('<!doctype html>'))).rejects.toThrow(
      'no commit'
    );
  });
});

it('reads both images from the real build-images.yml', async () => {
  const workflow = readFileSync(
    path.join(REPO_ROOT, '.github/workflows/build-images.yml'),
    'utf-8'
  );
  const filters = await loadImageFilters(workflow);
  expect(neededImages(['apps/web/src/App.tsx'], filters)).toEqual(['web']);
  expect(neededImages(['apps/api/server.ts'], filters)).toEqual(['api']);
});
