import { type RequestHandler } from 'express';

type HealthCheck = () => Promise<{ connected: boolean }>;

const CHECK_TIMEOUT_MS = 3000;
const RESULT_TTL_MS = 5000;

/** node-redis queues a ping while it reconnects, so a dead Redis never answers by itself. */
function passes(check: HealthCheck): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), CHECK_TIMEOUT_MS);
    check()
      .then(
        ({ connected }) => resolve(connected),
        () => resolve(false)
      )
      .finally(() => clearTimeout(timer));
  });
}

/**
 * `GET /api/health` for the uptime monitor: 200 or 503, and nothing about which
 * dependency failed or why. `/health` has the details, but nginx does not pass
 * it on. The route is public, so all requests within RESULT_TTL_MS share one
 * check instead of each taking a database connection.
 *
 * `commit` is what this image was built from (build arg APP_COMMIT, null in
 * development). The repo is public, so it reveals nothing; the changelog run
 * (`changelog/`) reads it to know what is live.
 */
export function createPublicHealthHandler(
  checks: HealthCheck[],
  commit: string | null = process.env.APP_COMMIT || null
): RequestHandler {
  let result: Promise<boolean> | null = null;
  let startedAt = 0;

  return async (_req, res) => {
    if (!result || Date.now() - startedAt >= RESULT_TTL_MS) {
      startedAt = Date.now();
      result = Promise.all(checks.map(passes)).then((all) => all.every(Boolean));
    }
    const healthy = await result;
    res
      .status(healthy ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ status: healthy ? 'ok' : 'unavailable', commit });
  };
}
