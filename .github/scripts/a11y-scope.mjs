// Decides which lanes of a11y.yml a pull request needs. Prints `frontend=` and
// `pdf=` lines for $GITHUB_OUTPUT.
//
// frontend: a file of the pull request can change what the web bundle renders,
//   and at least one such file changed since the last green run on this branch.
//   A run is green when every lane passed or was skipped by this script, so
//   "green, and nothing relevant since" still stands for the current commit.
// pdf: path filter only.
//
// Anything unclear (API error, rewritten history, file list cut off at the API
// limit) means: run.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKFLOW = /^\.github\/(workflows\/a11y\.yml|scripts\/a11y-scope\.mjs)$/;
const FRONTEND = /^(apps\/web|packages)\//;
// Never part of the bundle or of the lane. The lane's own specs and fixtures
// live in apps/web/tests/e2e and stay relevant, and so does other Markdown:
// agents and recipes in packages/shared are Markdown files.
const NOT_RENDERED =
  /\.(vitest|test|stories)\.tsx?$|\/__tests__\/|(^|\/)(README|CLAUDE[^/]*)\.md$|^packages\/eslint-config\//;
const PDF =
  /^(apps\/api\/services\/(pdf|fonts)\/|apps\/api\/scripts\/renderPdfFixtures\.ts$|packages\/canvas-editor\/|scripts\/a11y\/|pnpm-lock\.yaml$|package\.json$)/;

// GitHub's limits for the two file lists.
const MAX_PR_FILES = 3000;
const MAX_COMPARE_FILES = 300;

export const touchesFrontend = (files) =>
  files.some((f) => WORKFLOW.test(f) || (FRONTEND.test(f) && !NOT_RENDERED.test(f)));
export const touchesPdf = (files) => files.some((f) => WORKFLOW.test(f) || PDF.test(f));

/**
 * @param {string[]} prFiles all files of the pull request
 * @param {{ status: string, files: string[] } | null} sinceGreen comparison of
 *   the last green run's commit with the current one, null without a green run
 */
export function scope(prFiles, sinceGreen) {
  if (prFiles.length >= MAX_PR_FILES) return { frontend: true, pdf: true };
  const unchangedSinceGreen =
    sinceGreen !== null &&
    ['ahead', 'identical'].includes(sinceGreen.status) &&
    sinceGreen.files.length < MAX_COMPARE_FILES &&
    !touchesFrontend(sinceGreen.files);
  return {
    frontend: touchesFrontend(prFiles) && !unchangedSinceGreen,
    pdf: touchesPdf(prFiles),
  };
}

const gh = (path, jq, ...flags) =>
  execFileSync('gh', ['api', path, '--jq', jq, ...flags], { encoding: 'utf8' }).trim();

// A renamed file counts under both names: moving a component out of the bundle
// changes the bundle.
const NAMES = '.filename, (.previous_filename // empty)';

function main() {
  const { REPO, PR, BRANCH, HEAD_REPO, HEAD_SHA } = process.env;
  let result = { frontend: true, pdf: true };
  try {
    const prFiles = gh(
      `repos/${REPO}/pulls/${PR}/files?per_page=100`,
      `.[] | ${NAMES}`,
      '--paginate'
    ).split('\n');
    let sinceGreen = null;
    try {
      const query = new URLSearchParams({
        branch: BRANCH,
        event: 'pull_request',
        status: 'success',
        per_page: '20',
      });
      // Forks can use the same branch name.
      const green = gh(
        `repos/${REPO}/actions/workflows/a11y.yml/runs?${query}`,
        `[.workflow_runs[] | select(.head_repository.full_name == "${HEAD_REPO}")][0].head_sha // empty`
      );
      if (green) {
        sinceGreen = JSON.parse(
          gh(
            `repos/${REPO}/compare/${green}...${HEAD_SHA}`,
            `{status, files: [.files[] | ${NAMES}]}`
          )
        );
        console.error(
          `Last green run: ${green}, ${sinceGreen.status}, ${sinceGreen.files.length} files since.`
        );
      }
    } catch (error) {
      console.error(`No comparison with the last green run: ${error.message}`);
    }
    result = scope(prFiles, sinceGreen);
  } catch (error) {
    console.error(
      `Could not list the files of the pull request, running both lanes: ${error.message}`
    );
  }
  console.log(`frontend=${result.frontend}\npdf=${result.pdf}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
