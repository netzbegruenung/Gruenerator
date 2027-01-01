/**
 * Which pull requests went live between two deploys. No AI here: the answer comes
 * from git and from the path filters in build-images.yml.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { z } from 'zod';

import { type Deployed, type MergedPr, shaSchema } from './schemas.js';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

type Image = keyof Deployed;
const IMAGES: readonly Image[] = ['web', 'api'];

const VERSION_URLS: Record<Image, string> = {
  web: 'https://gruenerator.eu/version.json',
  api: 'https://gruenerator.eu/api/health',
};

/** True when `descendant` contains `ancestor`; a commit contains itself. */
export type IsAncestor = (ancestor: string, descendant: string) => boolean;

export type ImageFilters = (image: Image, file: string) => boolean;

interface ImageFiltersModule {
  matchesAny(globs: string[], file: string): boolean;
  parseFilters(workflowText: string): Map<string, string[]>;
}

/** Reads the path filters of both images from the text of build-images.yml. */
export async function loadImageFilters(workflowText: string): Promise<ImageFilters> {
  const file = path.join(REPO_ROOT, 'scripts/lib/image-filters.mjs');
  // Boundary cast: the module is plain JS outside this project's rootDir, so
  // TypeScript cannot see it.
  const lib = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as ImageFiltersModule;
  const filters = lib.parseFilters(workflowText);
  for (const image of IMAGES) {
    if (!filters.get(image)?.length) throw new Error(`build-images.yml: no filter for ${image}`);
  }
  return (image, changed) => lib.matchesAny(filters.get(image) ?? [], changed);
}

/**
 * The commits production runs. The status code proves nothing: an image without
 * /version.json answers 200 with the app shell, and /api/health names its commit
 * in a 503 too.
 */
export async function readDeployed(
  fetchJson: (url: string) => Promise<unknown>
): Promise<Deployed> {
  const read = async (image: Image): Promise<string> => {
    const url = VERSION_URLS[image];
    const answer = z.object({ commit: shaSchema }).safeParse(await fetchJson(url));
    if (!answer.success) throw new Error(`${url} names no commit`);
    return answer.data.commit;
  };
  return { web: await read('web'), api: await read('api') };
}

export function neededImages(files: string[], filters: ImageFilters): Image[] {
  return IMAGES.filter((image) => files.some((file) => filters(image, file)));
}

/** Work that no user can notice, judged by the conventional-commit type. */
export function isCandidateTitle(title: string): boolean {
  return !/^(chore|test|ci|build|refactor|docs|style)(\([^)]*\))?!?:/i.test(title);
}

/** One of the images was rolled back since the last run. */
export function isBehind(now: Deployed, before: Deployed, isAncestor: IsAncestor): boolean {
  return IMAGES.some(
    (image) => now[image] !== before[image] && isAncestor(now[image], before[image])
  );
}

/**
 * PRs whose every part is live now and was not before. A PR that needs both images
 * counts once the later of the two is deployed.
 */
export function newlyLive<P extends Pick<MergedPr, 'mergeSha' | 'files'>>(
  prs: P[],
  before: Deployed,
  now: Deployed,
  filters: ImageFilters,
  isAncestor: IsAncestor
): P[] {
  return prs.filter((pr) => {
    const images = neededImages(pr.files, filters);
    const liveIn = (deployed: Deployed): boolean =>
      images.every((image) => isAncestor(pr.mergeSha, deployed[image]));
    return images.length > 0 && liveIn(now) && !liveIn(before);
  });
}

// ── git ─────────────────────────────────────────────────────────────────────
function git(args: string[]): string {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

export const isAncestorInGit: IsAncestor = (ancestor, descendant) => {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: REPO_ROOT,
      stdio: 'ignore',
    });
    return true;
  } catch (err) {
    // 1 means "no"; anything else (unknown commit, shallow clone) is a broken run.
    if (err instanceof Error && 'status' in err && err.status === 1) return false;
    throw new Error(`git cannot compare ${ancestor} with ${descendant}`, { cause: err });
  }
};

/**
 * Every PR merge in the deployed commits since the older of the two images before.
 * Not --first-parent: a stacked PR is merged into the branch of another one.
 */
export function listMergedPrs(before: Deployed, now: Deployed): Omit<MergedPr, 'title' | 'body'>[] {
  const since = git(['merge-base', before.web, before.api]).trim();
  const log = git([
    'log',
    '--merges',
    '--grep=^Merge pull request #',
    '--format=%H %s',
    now.web,
    now.api,
    '--not',
    since,
  ]);
  return log
    .split('\n')
    .map((line) => /^([0-9a-f]{40}) Merge pull request #(\d+) /.exec(line))
    .filter((match) => match !== null)
    .map(([, mergeSha, number]) => ({
      number: Number(number),
      mergeSha,
      files: git(['diff', '--name-only', `${mergeSha}^1`, mergeSha])
        .split('\n')
        .filter(Boolean),
    }));
}
