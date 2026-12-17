import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GithubIssueError, labelsFor, postGithubIssue } from './githubIssues.js';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GITHUB_SUPPORT_TOKEN', 'tok');
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('labelsFor', () => {
  it('maps bug and feature to the GitHub labels', () => {
    expect(labelsFor('bug', 'chat')).toEqual(['support', 'bug', 'area: chat']);
    expect(labelsFor('feature', 'sites')).toEqual(['support', 'enhancement', 'area: sites']);
  });

  it('adds no kind label for questions and no_issue', () => {
    expect(labelsFor('question', 'web')).toEqual(['support', 'area: web']);
    expect(labelsFor('no_issue', 'web')).toEqual(['support', 'area: web']);
  });
});

describe('postGithubIssue', () => {
  it('posts to the repo issues endpoint with the token', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ number: 7, html_url: 'https://github.com/x/y/issues/7' }), {
        status: 201,
      })
    );
    const issue = await postGithubIssue({ title: 'T', body: 'B', labels: ['support'] });
    expect(issue).toEqual({ number: 7, url: 'https://github.com/x/y/issues/7' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.github.com/repos/netzbegruenung/Gruenerator/issues');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok');
    expect(headers['X-GitHub-Api-Version']).toBe('2022-11-28');
    expect(JSON.parse(init.body as string)).toEqual({ title: 'T', body: 'B', labels: ['support'] });
  });

  it('throws GithubIssueError with the status on rejection', async () => {
    fetchMock.mockResolvedValue(new Response('{"message":"Validation Failed"}', { status: 422 }));
    await expect(postGithubIssue({ title: 'T', body: 'B', labels: [] })).rejects.toMatchObject({
      name: 'GithubIssueError',
      status: 422,
    });
  });

  it('throws GithubIssueError without a token', async () => {
    vi.stubEnv('GITHUB_SUPPORT_TOKEN', '');
    await expect(postGithubIssue({ title: 'T', body: 'B', labels: [] })).rejects.toBeInstanceOf(
      GithubIssueError
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('wraps network failures as GithubIssueError without status', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(postGithubIssue({ title: 'T', body: 'B', labels: [] })).rejects.toMatchObject({
      name: 'GithubIssueError',
      status: null,
    });
  });
});
