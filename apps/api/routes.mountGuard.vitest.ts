import express, { type Application } from 'express';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { traceApp, type TracedApp, type TracedRoute } from './routes.chainTrace.js';
import { use, type Access, type AccessKind, type Mounter, type Step } from './routes.mount.js';

/**
 * Every route of the built app against the access its mount declares in routes.ts.
 * There is no list of routes here: a new mount is checked from its first day.
 *
 * Two failures this stands for, both of which have been in production:
 *
 *  1. `/api/internal` was gated per router, and every router added later was open
 *     by default: route-stats and gruene-api answered anonymous callers.
 *  2. A guard set after a ts-rest mount never runs for that contract's routes,
 *     because createExpressEndpoints registers them directly on `app`. That left
 *     /api/exports open.
 *
 * `mount` rules both out as long as nothing goes around it. What a request really
 * passes comes from Express (see routes.chainTrace.ts), not from the declaration.
 */

interface RecordedMount {
  accesses: Access[];
  gates: Step[];
  routes: Step[];
  /** Layers on the app: the gates are [from, servesFrom), the routes [servesFrom, to). */
  from: number;
  servesFrom: number;
  to: number;
}

const mounts = vi.hoisted((): RecordedMount[] => {
  process.env['MCP_SERVER_ENABLED'] = 'true';
  process.env['DISABLE_RATE_LIMITS'] = 'true';
  return [];
});

vi.mock('./routes.mount.js', async (importOriginal) => {
  const actual = await importOriginal<{ createMounter: (app: Application) => Mounter }>();
  const layersOn = (app: Application): number =>
    (app as unknown as { router: { stack: unknown[] } }).router.stack.length;
  return {
    ...actual,
    createMounter(app: Application): Mounter {
      const { mount, gate } = actual.createMounter(app);
      return {
        gate,
        mount(gates, ...routes) {
          const gatesOnly = express();
          actual.createMounter(gatesOnly).mount(gates);
          const from = layersOn(app);
          mount(gates, ...routes);
          const steps = [gates].flat().filter((step) => typeof step !== 'function');
          const served = routes.filter((route): route is Step => typeof route !== 'function');
          mounts.push({
            accesses: steps.filter((step): step is Access => 'access' in step),
            gates: steps,
            routes: served,
            from,
            servesFrom: from + layersOn(gatesOnly),
            to: layersOn(app),
          });
        },
      };
    },
  };
});

// Only what an inline condition in routes.ts calls itself. Every other handler is
// swapped by traceApp, under its own name.
vi.mock('./middleware/authMiddleware.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  const actual = await importOriginal<{ default: object }>();
  const gates = { requireAuth: passes('requireAuth'), optionalAuth: passes('optionalAuth') };
  return { ...actual, ...gates, default: { ...actual.default, ...gates } };
});

vi.mock('./middleware/requireAiConsent.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  const gate = passes('requireAiConsent');
  return { ...(await importOriginal<object>()), requireAiConsent: gate, default: gate };
});

// Unnamed on the app as well: for real they would turn the request away.
vi.mock('./middleware/rateLimitMiddleware.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  return {
    ...(await importOriginal<object>()),
    rateLimitMiddleware: (resource: string) => passes(`rateLimitMiddleware(${resource})`),
  };
});

vi.mock('./services/earlyAccess/earlyAccess.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  return {
    ...(await importOriginal<object>()),
    requireEarlyAccess: (feature: string) => passes(`requireEarlyAccess(${feature})`),
  };
});

type Served = Pick<TracedRoute, 'key' | 'method' | 'path' | 'chain'>;

/** The middlewares that find out who is calling. */
const LOGINS = [
  'requireAuth',
  'optionalAuth',
  'requireAdminToken',
  'requireApiKey',
  'requireAddinAuth',
  'requireRunToken',
];

const loginsOf = (chain: string[]): string[] => chain.filter((label) => LOGINS.includes(label));

const KEEPS_PROMISE: Record<AccessKind, (logins: string[], listedAsOpen: boolean) => boolean> = {
  public: (logins) => logins.length === 0,
  optional: (logins) => logins.includes('optionalAuth'),
  user: (logins) => logins.includes('requireAuth'),
  adminToken: (logins) => logins.includes('requireAdminToken'),
  own: (logins, listedAsOpen) => logins.length > 0 !== listedAsOpen,
};

const withoutParamNames = (path: string): string => path.replace(/:\w+/g, ':');
const isBelow = (path: string, prefix: string): boolean => `${path}/`.startsWith(`${prefix}/`);
const openPaths = (access: Access): string[] =>
  (access.open ?? []).map((path) => `${String(access.path)}${path === '/' ? '' : path}`);

describe('the routes of the API', () => {
  let traced: TracedApp;

  /**
   * A function that answers by itself is no route to Express. What comes before it
   * is in the chain of the request below its path.
   */
  const answeredBy = ({ path, handlers }: Step): Served[] =>
    [path].flat().flatMap((served) => {
      const probe = traced.unrouted.find(({ key }) => key.startsWith(`GET ${String(served)}/`));
      if (typeof served !== 'string' || !probe) return [];
      return handlers
        .filter(({ name }) => probe.chain.includes(name))
        .map(({ name }) => ({
          key: `${name} on ${served}`,
          method: 'ALL',
          path: served,
          chain: probe.chain.slice(0, probe.chain.indexOf(name)),
        }));
    });

  const servedBy = (mount: RecordedMount): Served[] => [
    ...traced.routes.filter(
      (route) => route.topLevelIndex >= mount.servesFrom && route.topLevelIndex < mount.to
    ),
    ...mount.routes.flatMap(answeredBy),
  ];

  /** The most specific access of the mount that covers the route. */
  const accessFor = (route: Served, mount: RecordedMount): Access | null => {
    const covering = mount.accesses
      .flatMap((access) => [access.path].flat().map((path) => ({ access, path })))
      .filter(({ path }) => isBelow(route.path, path))
      .sort((a, b) => b.path.length - a.path.length);
    return covering[0]?.access ?? null;
  };

  beforeAll(async () => {
    const { setupRoutes } = await import('./routes.js');
    traced = await traceApp(setupRoutes);
  }, 240_000);

  it('are all put there by a mount', () => {
    expect(mounts.length).toBeGreaterThan(100);
    const around = traced.routes.filter(
      ({ topLevelIndex }) => !mounts.some((m) => topLevelIndex >= m.from && topLevelIndex < m.to)
    );
    expect(around.map(({ key }) => key)).toEqual([]);
  });

  it('let in whom their mount declares', () => {
    const broken = mounts.flatMap((mount) =>
      servedBy(mount).flatMap((route) => {
        const access = accessFor(route, mount);
        if (!access) return [`${route.key}: outside of every path its mount declares`];
        const logins = loginsOf(route.chain);
        return KEEPS_PROMISE[access.access](logins, openPaths(access).includes(route.path))
          ? []
          : [`${route.key}: declared ${access.access}, passes ${logins.join(' > ') || 'no login'}`];
      })
    );
    expect(broken).toEqual([]);
  });

  /** A gate on a misspelt path is silently off. */
  it('exist below every path a mount sets a gate on', () => {
    const idle = mounts.flatMap((mount) => {
      const served = servedBy(mount);
      const hasRoute = ({ method }: Step, path: string | RegExp): boolean =>
        served.some(
          (route) =>
            (method === 'use' || ['POST', 'ALL'].includes(route.method)) &&
            (typeof path === 'string'
              ? isBelow(withoutParamNames(route.path), withoutParamNames(path))
              : path.test(route.path))
        );
      return [
        ...mount.gates.flatMap((gate) =>
          [gate.path].flat().filter((path) => !hasRoute(gate, path))
        ),
        ...mount.accesses
          .flatMap(openPaths)
          .filter((path) => !served.some((route) => route.path === path)),
      ];
    });
    expect(idle.map(String)).toEqual([]);
  });

  /** `requireAiConsent` lets a caller without `req.user` through. */
  it('ask for the AI consent after the login', () => {
    const early = traced.routes.filter(({ chain }) => {
      const consent = chain.indexOf('requireAiConsent');
      return consent >= 0 && loginsOf(chain.slice(0, consent)).length === 0;
    });
    expect(early.map(({ key }) => key)).toEqual([]);
    expect(traced.routes.some(({ chain }) => chain.includes('requireAiConsent'))).toBe(true);
  });

  it('do not decide whether /api/internal is closed: its prefix does', () => {
    const probes = traced.unrouted.filter(({ key }) => key.includes(' /api/internal/'));
    expect(probes.length).toBeGreaterThan(0);
    for (const { key, chain } of probes) {
      expect(loginsOf(chain)[0], key).toBe('requireAdminToken');
    }
  });

  /**
   * `/api/thumbs` must stay OPEN: a native `<Image>` and a plain `<img>` cannot send
   * an Authorization header, so the permission travels in the URL as an HMAC minted
   * by an endpoint that already checked access. A login here looks like hardening and
   * is a total outage of every preview in the mobile app, which is how reel thumbnails
   * were broken before this endpoint existed.
   */
  it('leave /api/thumbs without a login', () => {
    const thumbs = traced.routes.filter(({ path }) => isBelow(path, '/api/thumbs'));
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs.flatMap(({ chain }) => loginsOf(chain))).toEqual([]);
  });
});

describe('a mount without an access', () => {
  it('does not compile', () => {
    // `pnpm typecheck` is the assertion: an unused @ts-expect-error is an error.
    const attempts = ({ mount }: Mounter, mountRouter: (app: Application) => void): void => {
      // @ts-expect-error -- only the routes
      mount(mountRouter);
      // @ts-expect-error -- no gates at all
      mount([], mountRouter);
      // @ts-expect-error -- a gate, but nobody said who may come in
      mount(use('/api/example', express.json()), mountRouter);
      // @ts-expect-error -- the access has to come first, ahead of the other gates
      mount([use('/api/example', express.json())], mountRouter);
    };
    expect(attempts).toBeTypeOf('function');
  });
});
