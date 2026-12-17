/**
 * GitHub issues from support threads: the one place that talks to the GitHub
 * REST API for them. Fine-grained token, Issues: write, only this repo.
 */
import { type SupportIssueArea, type SupportIssueKind } from '@gruenerator/contracts';

const ISSUES_URL = 'https://api.github.com/repos/netzbegruenung/Gruenerator/issues';
const TIMEOUT_MS = 15_000;

export class GithubIssueError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
    this.name = 'GithubIssueError';
  }
}

/** A token is set, so admins can turn support drafts into issues. */
export function githubIssuesConfigured(): boolean {
  return Boolean(process.env.GITHUB_SUPPORT_TOKEN);
}

export function labelsFor(kind: SupportIssueKind, area: SupportIssueArea): string[] {
  const kindLabel = kind === 'bug' ? 'bug' : kind === 'feature' ? 'enhancement' : null;
  return ['support', ...(kindLabel ? [kindLabel] : []), `area: ${area}`];
}

export async function postGithubIssue(input: {
  title: string;
  body: string;
  labels: string[];
}): Promise<{ number: number; url: string }> {
  const token = process.env.GITHUB_SUPPORT_TOKEN;
  if (!token) throw new GithubIssueError('GITHUB_SUPPORT_TOKEN is not set', null);

  let res: Response;
  try {
    res = await fetch(ISSUES_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new GithubIssueError(`GitHub is unreachable: ${String(error)}`, null);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new GithubIssueError(`GitHub rejected the issue: ${res.status} ${detail}`, res.status);
  }
  const data = (await res.json()) as { number: number; html_url: string };
  return { number: data.number, url: data.html_url };
}
