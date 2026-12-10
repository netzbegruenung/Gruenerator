/**
 * GitHub issues from support threads: the one place that talks to the GitHub
 * REST API for them. Fine-grained token, Issues: write, only this repo.
 */

/** A token is set, so admins can turn support drafts into issues. */
export function githubIssuesConfigured(): boolean {
  return Boolean(process.env.GITHUB_SUPPORT_TOKEN);
}
