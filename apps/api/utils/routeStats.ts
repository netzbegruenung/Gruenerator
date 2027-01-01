/**
 * Route Statistics Tracking
 * Tracks API route usage for analytics
 * Extracted from routes.js for better modularity
 */

import { type RequestHandler } from 'express';

/**
 * Route usage statistics tracker
 * Buffers stats in memory for periodic batch updates
 */
export class RouteStatsTracker {
  private stats: Map<string, number>;

  constructor() {
    this.stats = new Map();
  }

  /**
   * Track a route access
   */
  track(method: string, routePattern: string): void {
    const key = `${method} ${routePattern}`;
    this.stats.set(key, (this.stats.get(key) || 0) + 1);
  }

  /**
   * Get current stats (returns a copy)
   */
  getStats(): Map<string, number> {
    return new Map(this.stats);
  }

  /**
   * Get stats as plain object
   */
  getStatsObject(): Record<string, number> {
    return Object.fromEntries(this.stats);
  }

  /**
   * Check if there are any stats to flush
   */
  hasStats(): boolean {
    return this.stats.size > 0;
  }

  /**
   * Clear stats and return the previous values
   */
  flush(): Map<string, number> {
    const batch = new Map(this.stats);
    this.stats.clear();
    return batch;
  }
}

/** Counted when no registered route took the request (404, middleware reply). */
export const UNMATCHED_ROUTE = '(unmatched)';

/**
 * Counts each request under the registered pattern of its route, never its path:
 * paths carry share tokens. The pattern is read when Express matches the route,
 * because `req.baseUrl` is reset once a handler passes an error on.
 *
 * `req.baseUrl` is the requested text of the mount, so a router must not be
 * mounted on a path with parameters (guarded in routeStats.vitest.ts).
 */
export function trackRoutes(tracker: RouteStatsTracker): RequestHandler {
  return (req, res, next) => {
    let route: { path: string | RegExp | string[] } | undefined;
    let pattern = UNMATCHED_ROUTE;
    Object.defineProperty(req, 'route', {
      configurable: true,
      enumerable: true,
      get: () => route,
      set: (matched: typeof route) => {
        route = matched;
        if (!matched) return;
        const path = String(matched.path);
        // The SPA catch-all only passes API requests on.
        pattern = path === '{*splat}' ? UNMATCHED_ROUTE : req.baseUrl.toLowerCase() + path;
      },
    });
    // 'close' also fires for streams the client aborts.
    res.once('close', () => tracker.track(req.method, pattern));
    next();
  };
}
