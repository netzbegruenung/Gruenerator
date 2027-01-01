/**
 * The changelog in three commands, connected through files in `--dir`, so that each
 * step of the workflow gets only the token it needs:
 *
 *   collect [--from <sha>] [--web <sha>] [--api <sha>]  GH_TOKEN      → input.json
 *   judge   --live <checkout> [--model <id>]            Claude token  → result.json
 *   write   [--heading <text>]                          no token      → page, state.json,
 *                                                                       pr-body.md, summary.md
 *
 * `collect` writes no input.json and `write` no pr-body.md when there is nothing to
 * announce; both end with exit code 0.
 */

import { execFile } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';

import { z } from 'zod';

import { askReadOnlyAgent } from '../readOnlyAgent.js';
import { DOCS_PAGES } from '../services/docs/docsIndex.generated.js';
import { neutralizeGithubMentions } from '../utils/githubMentions.js';
import { parallelLimit } from '../utils/parallelLimit.js';

import {
  type ImageFilters,
  isAncestorInGit,
  type IsAncestor,
  isBehind,
  isCandidateTitle,
  listMergedPrs,
  loadImageFilters,
  newlyLive,
  readDeployed,
  REPO_ROOT,
} from './deployedPrs.js';
import {
  classifyPrs,
  composeEntry,
  findGatedPoints,
  findOpenedFeatures,
  nextHeld,
  withdraw,
} from './judge.js';
import { germanDate, insertEntry, renderEntry } from './page.js';
import {
  type Deployed,
  type Input,
  inputSchema,
  type MergedPr,
  type Result,
  resultSchema,
  shaSchema,
  type State,
  stateSchema,
} from './schemas.js';

const STATE_PATH = path.join(REPO_ROOT, 'documentation/changelog/state.json');
const PAGE_PATH = path.join(REPO_ROOT, 'documentation/docs/sonstiges/was-ist-neu.mdx');
const PAGE_URL = '/docs/sonstiges/was-ist-neu';
const FILTERS_PATH = path.join(REPO_ROOT, '.github/workflows/build-images.yml');
const DEFAULT_MODEL = 'claude-sonnet-5';
/** GitHub refuses a body above 65,536 characters. */
const PR_BODY_MAX_CHARS = 60_000;

// ── collect ─────────────────────────────────────────────────────────────────

export interface CollectDeps {
  listMergedPrs: typeof listMergedPrs;
  filters: ImageFilters;
  isAncestor: IsAncestor;
  readPr: (number: number) => Promise<Pick<MergedPr, 'title' | 'body'>>;
}

/** The PRs to judge, or null when this deploy brought nothing to announce. */
export async function collect(
  before: Deployed,
  now: Deployed,
  deps: CollectDeps
): Promise<Input | null> {
  for (const commit of [now.web, now.api]) {
    if (!deps.isAncestor(commit, 'origin/master')) {
      throw new Error(`the deployed commit ${commit} is not on master`);
    }
  }
  if (isBehind(now, before, deps.isAncestor)) {
    console.log('Production was rolled back since the last entry. Nothing to do.');
    return null;
  }
  const live = newlyLive(
    deps.listMergedPrs(before, now),
    before,
    now,
    deps.filters,
    deps.isAncestor
  );
  const described = await parallelLimit(
    live.map((pr) => async () => ({ ...pr, ...(await deps.readPr(pr.number)) })),
    8
  );
  const prs = described.filter((pr) => isCandidateTitle(pr.title));
  console.log(`${live.length} PRs are newly live, ${prs.length} of them may be visible to users.`);
  return prs.length > 0 ? { before, now, prs } : null;
}

// ── judge ───────────────────────────────────────────────────────────────────

async function judge(input: Input, state: State, cwd: string, model: string): Promise<Result> {
  const ctx = { cwd, model, ask: askReadOnlyAgent };
  const [verdicts, opened] = await Promise.all([
    classifyPrs(input.prs, state.held, ctx),
    findOpenedFeatures(state.held, ctx),
  ]);
  const visible = verdicts
    .filter((v) => v.visibility === 'visible')
    .map(({ number, summary, audience }) => ({ number, summary, audience }));
  const docPages = DOCS_PAGES.filter((page) => page.url !== PAGE_URL);
  const draft =
    visible.length + opened.length > 0
      ? await composeEntry(visible, opened, docPages, ctx)
      : { neu: [], verbessert: [], leftOut: [] };
  const checked = withdraw(draft, await findGatedPoints(draft, ctx), [
    ...visible,
    ...opened.flatMap((feature) => feature.prs),
  ]);
  return {
    entry: checked.entry,
    held: nextHeld(state.held, opened, [...verdicts, ...checked.verdicts]),
    dropped: verdicts
      .filter((v) => v.visibility === 'dropped')
      .map(({ number, reason }) => ({ number, reason })),
  };
}

// ── write ───────────────────────────────────────────────────────────────────

/**
 * Text of the AI inside a PR body: it must not close issues, notify people or hide
 * what follows in an HTML comment.
 */
function quoted(text: string): string {
  const flat = text.replace(/\s+/g, ' ').replace(/`/g, "'").replace(/</g, '&lt;');
  return neutralizeGithubMentions(flat)
    .replace(/#(?=\d)/g, '#<!---->')
    .replace(/\bGH-(?=\d)/gi, '$&<!---->')
    .replace(/:\/\//g, ':<!---->//');
}

function report({ before, now }: Input, { entry, held, dropped }: Result): string {
  const refs = (numbers: number[]): string => numbers.map((n) => `#${n}`).join(', ');
  const list = (lines: string[]): string => lines.join('\n') || 'None.';
  return [
    'Proposed by the changelog workflow after a deploy. Merging publishes the entry; edit the page in this branch first if needed.',
    `Web \`${before.web.slice(0, 10)}\` → \`${now.web.slice(0, 10)}\`, API \`${before.api.slice(0, 10)}\` → \`${now.api.slice(0, 10)}\``,
    '## Announced',
    list([
      ...entry.neu.map((p) => `- **${quoted(p.title)}** (${refs(p.prs)})`),
      ...entry.verbessert.map((p) => `- ${quoted(p.text)} (${refs(p.prs)})`),
    ]),
    '## Held back until the feature is open to everybody',
    list(
      held.map(
        (f) =>
          `- **${quoted(f.feature)}**: ${quoted(f.reason)}. Gate: ${quoted(f.gate)} (${refs(f.prs.map((pr) => pr.number))})`
      )
    ),
    '## Left out',
    list(
      [...dropped, ...entry.leftOut]
        .sort((a, b) => a.number - b.number)
        .map((pr) => `- #${pr.number}: ${quoted(pr.reason)}`)
    ),
  ].join('\n\n');
}

function shorten(body: string): string {
  if (body.length <= PR_BODY_MAX_CHARS) return body;
  const cut = body.slice(0, body.lastIndexOf('\n', PR_BODY_MAX_CHARS));
  return `${cut}\n\nShortened. The full list is in the workflow summary.`;
}

export interface Proposal {
  page: string;
  state: State;
  prBody: string;
  summary: string;
}

/** The files of the PR, or null when no user would notice anything. */
export function propose(
  input: Input,
  result: Result,
  page: string,
  heading: string
): Proposal | null {
  const { entry, held } = result;
  if (entry.neu.length + entry.verbessert.length === 0) return null;
  const summary = report(input, result);
  return {
    page: insertEntry(page, renderEntry(entry, heading)),
    state: { ...input.now, held },
    prBody: shorten(summary),
    summary,
  };
}

// ── Command line ────────────────────────────────────────────────────────────

function readJson<T>(file: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(readFileSync(file, 'utf-8')));
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Null for an answer that is not JSON: an older image answers with the app shell. */
async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  return response.json().catch(() => null);
}

async function readPr(number: number): Promise<Pick<MergedPr, 'title' | 'body'>> {
  const { stdout } = await promisify(execFile)(
    'gh',
    ['pr', 'view', String(number), '--json', 'title,body'],
    { cwd: REPO_ROOT }
  );
  return z.object({ title: z.string(), body: z.string() }).parse(JSON.parse(stdout));
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      from: { type: 'string' },
      web: { type: 'string' },
      api: { type: 'string' },
      live: { type: 'string' },
      model: { type: 'string', default: DEFAULT_MODEL },
      heading: { type: 'string' },
    },
  });
  if (!values.dir) throw new Error('--dir is missing');
  const file = (name: string): string => path.join(path.resolve(values.dir ?? ''), name);
  const state = readJson(STATE_PATH, stateSchema);

  switch (positionals[0]) {
    case 'collect': {
      rmSync(file('input.json'), { force: true });
      const from = values.from ? shaSchema.parse(values.from) : null;
      const before = from ? { web: from, api: from } : { web: state.web, api: state.api };
      const now =
        values.web && values.api
          ? { web: shaSchema.parse(values.web), api: shaSchema.parse(values.api) }
          : await readDeployed(fetchJson);
      const input = await collect(before, now, {
        listMergedPrs,
        filters: await loadImageFilters(readFileSync(FILTERS_PATH, 'utf-8')),
        isAncestor: isAncestorInGit,
        readPr,
      });
      if (input) writeJson(file('input.json'), input);
      return;
    }
    case 'judge': {
      if (!values.live) throw new Error('--live is missing');
      const input = readJson(file('input.json'), inputSchema);
      writeJson(file('result.json'), await judge(input, state, values.live, values.model));
      return;
    }
    case 'write': {
      for (const name of ['pr-body.md', 'summary.md']) rmSync(file(name), { force: true });
      const proposal = propose(
        readJson(file('input.json'), inputSchema),
        readJson(file('result.json'), resultSchema),
        readFileSync(PAGE_PATH, 'utf-8'),
        values.heading ?? germanDate(new Date())
      );
      if (!proposal) {
        console.log('No change is visible to users. Nothing to propose.');
        return;
      }
      writeFileSync(PAGE_PATH, proposal.page);
      writeJson(STATE_PATH, proposal.state);
      writeFileSync(file('pr-body.md'), proposal.prBody);
      writeFileSync(file('summary.md'), proposal.summary);
      return;
    }
    default:
      throw new Error('usage: changelog collect|judge|write --dir <dir>');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
