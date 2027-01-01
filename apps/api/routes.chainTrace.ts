/**
 * Test support: which middlewares does a request to a route really pass, and in
 * which order?
 *
 * The answer comes from Express itself. `setupRoutes` builds the real app, every
 * handler in it is swapped for one that writes its label down and calls `next()`,
 * and a real HTTP request per route collects the labels. Nothing here re-implements
 * path matching, so the chain is what production runs, minus what the handlers do.
 */

import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';

import express, {
  type Application,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';

import type { AddressInfo } from 'node:net';

const LABEL = Symbol('chainLabel');
const MOUNT_PATH = Symbol('chainMountPath');
const TARGET_HEADER = 'x-chain-target';

type PathPattern = string | RegExp;
type Handle = RequestHandler & { [LABEL]?: string; stack?: Layer[] };

/** The part of a `router` v2 layer this file reads. */
interface Layer {
  handle: Handle;
  method?: string;
  route?: { path: PathPattern | PathPattern[]; stack: Layer[] };
  [MOUNT_PATH]?: PathPattern | PathPattern[];
}

type Traced = Request & { chain?: string[] };

export interface TracedRoute {
  /** `GET /api/boards/:id`; `ALL` for `app.all`. */
  key: string;
  method: string;
  path: string;
  /** Index of the layer on the app itself this route belongs to. */
  topLevelIndex: number;
  chain: string[];
}

export interface TracedApp {
  routes: TracedRoute[];
  /** What a request below a mounted prefix passes when no route answers it. */
  unrouted: { key: string; chain: string[] }[];
}

/** A stand-in for a gate: notes that the request passed it. */
export function passes(label: string): RequestHandler {
  const handler: Handle = (req: Traced, _res: Response, next: NextFunction) => {
    req.chain?.push(label);
    next();
  };
  handler[LABEL] = label;
  return handler;
}

/** Source of a function without the import counters the test transform adds. */
const sourceOf = (fn: unknown): string => String(fn).replace(/__vi_import_\d+__/g, 'import');

const limiterCounts = new Map<string, number>();

/**
 * Stand-in for `express-rate-limit`. The label carries window, maximum and a
 * digest of every option, and two limiters with equal options stay apart: each
 * instance counts on its own.
 */
export function limiterLabel(options: Record<string, unknown>): string {
  const described = Object.keys(options)
    .sort()
    .map((name) => {
      const value = options[name];
      return `${name}=${typeof value === 'function' ? sourceOf(value) : JSON.stringify(value)}`;
    })
    .join('\n');
  const digest = createHash('sha256').update(described).digest('hex').slice(0, 4);
  const minutes = Number(options['windowMs']) / 60_000;
  const max = options['max'] ?? options['limit'];
  const label = `limit(${typeof max === 'function' ? 'fn' : String(max)}/${minutes}min ${digest})`;
  const seen = (limiterCounts.get(label) ?? 0) + 1;
  limiterCounts.set(label, seen);
  return seen === 1 ? label : `${label}#${seen}`;
}

/** `use` keeps no trace of its path on the layer; the walk below needs it. */
function rememberMountPaths(): void {
  const routerPrototype = Object.getPrototypeOf(Object.getPrototypeOf(express.Router())) as {
    use: (this: { stack: Layer[] }, ...args: unknown[]) => unknown;
  };
  const originalUse = routerPrototype.use;
  routerPrototype.use = function use(...args) {
    const before = this.stack.length;
    const result = originalUse.apply(this, args);
    let first = args[0];
    while (Array.isArray(first) && first.length > 0) first = first[0];
    const path = typeof first === 'function' ? '/' : (args[0] as PathPattern | PathPattern[]);
    for (const layer of this.stack.slice(before)) layer[MOUNT_PATH] = path;
    return result;
  };
}
rememberMountPaths();

const asList = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);
const join = (prefix: string, path: string): string =>
  `${prefix}${path === '/' ? '' : path}`.replace(/\/{2,}/g, '/') || '/';

const SAMPLE_ID = '11111111-1111-4111-8111-111111111111';
const toUrl = (pattern: string): string =>
  pattern
    .replace(/\{([^}]*)\}/g, '$1')
    .replace(/[:*][A-Za-z_]\w*/g, SAMPLE_ID)
    .replace(/\\/g, '');

const isPassThrough = (fn: Handle): boolean =>
  /^\(_req, _res, next\) => next\(\)$/.test(sourceOf(fn).replace(/\s+/g, ' ').trim());

interface Target {
  route: TracedRoute;
  layerRoute: NonNullable<Layer['route']>;
}

// Shared by every app traced in one process: the routers are module singletons,
// so a second app mounts the handlers the first one has already swapped.
const targets: Target[] = [];
const seenLayers = new Set<Layer>();

/** Swaps every handler for a tracing one and lists the routes on the way. */
function instrument(app: Application): string[] {
  const prefixes = new Set<string>();

  const traceRoute = (layer: Layer, prefix: string, topLevelIndex: number): void => {
    const route = layer.route!;
    const methods = [...new Set(route.stack.map((inner) => inner.method?.toUpperCase() ?? 'ALL'))];
    for (const pattern of asList(route.path)) {
      if (typeof pattern !== 'string') throw new Error(`route with a RegExp path: ${pattern}`);
      const path = join(prefix, pattern);
      for (const method of methods) {
        targets.push({
          layerRoute: route,
          route: { key: `${method} ${path}`, method, path, topLevelIndex, chain: [] },
        });
      }
    }
    if (seenLayers.has(layer)) return;
    seenLayers.add(layer);
    const lastOf = new Map<string, Layer>();
    for (const inner of route.stack) lastOf.set(inner.method?.toUpperCase() ?? 'ALL', inner);
    for (const inner of route.stack) {
      const original = inner.handle;
      const method = inner.method?.toUpperCase() ?? 'ALL';
      const label = original[LABEL] ?? (original.name || '<anonymous>');
      const isLast = lastOf.get(method) === inner;
      inner.handle = (req: Traced, res, next) => {
        const target = targets[Number(req.headers[TARGET_HEADER] ?? -1)];
        const isTarget = target?.layerRoute === route && target.route.method === method;
        if (isPassThrough(original)) {
          // A function that only calls next() is no gate.
        } else if (isLast && !original[LABEL]) {
          // Another route in front: it answers first, unless its handler passes on.
          req.chain?.push(isTarget ? 'handler' : `[${method} ${String(route.path)}]`);
        } else {
          req.chain?.push(label);
        }
        if (isTarget && isLast) res.json(req.chain);
        else next();
      };
    }
  };

  let requestContext = 0;
  const walk = (stack: Layer[], prefix: string, outerIndex: number | null): void => {
    stack.forEach((layer, index) => {
      const topLevelIndex = outerIndex ?? index;
      if (layer.route) {
        traceRoute(layer, prefix, topLevelIndex);
        return;
      }
      const paths = asList(layer[MOUNT_PATH] ?? '/');
      if (outerIndex === null) {
        for (const path of paths) {
          if (typeof path === 'string' && path !== '/') prefixes.add(path);
        }
      }
      if (layer.handle.stack) {
        for (const path of paths) {
          if (typeof path !== 'string') throw new Error(`router on a RegExp path: ${path}`);
          walk(layer.handle.stack, join(prefix, path), topLevelIndex);
        }
        return;
      }
      if (seenLayers.has(layer)) return;
      seenLayers.add(layer);
      // Error handlers never see these requests; a labelled gate traces itself.
      if (layer.handle.length === 4 || layer.handle[LABEL]) return;
      if (outerIndex === null && !layer.handle.name) {
        // Unnamed functions on the app are the inline conditions of routes.ts. They
        // run for real, so the chain shows which gate they let the request into.
        // The ones on every API path only prepare the request.
        if (paths[0] === '/api/*splat')
          layer.handle = passes(`request context ${++requestContext}`);
        return;
      }
      const label = layer.handle.name || '<anonymous>';
      layer.handle = passes(label);
    });
  };

  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, '', null);
  return [...prefixes];
}

/** Builds the app with `setup`, then asks it for the chain of every route. */
export async function traceApp(setup: (app: Application) => Promise<void>): Promise<TracedApp> {
  const app = express();
  app.use((req: Traced, _res, next) => {
    req.chain = [];
    next();
  });
  await setup(app);
  const firstTarget = targets.length;
  const prefixes = instrument(app);
  app.use((req: Traced, res) => {
    res.json(req.chain);
  });

  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const ask = async (method: string, path: string, target = -1): Promise<string[]> => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: method === 'ALL' ? 'GET' : method,
      headers: { [TARGET_HEADER]: String(target) },
    });
    const body: unknown = await response.json();
    if (!Array.isArray(body)) {
      throw new Error(`${method} ${path} was answered with ${response.status} before its handler`);
    }
    return body as string[];
  };

  try {
    const routes: TracedRoute[] = [];
    for (let index = firstTarget; index < targets.length; index++) {
      const { route } = targets[index]!;
      route.chain = await ask(route.method, toUrl(route.path), index);
      routes.push(route);
    }
    const unrouted: TracedApp['unrouted'] = [];
    for (const prefix of prefixes) {
      for (const method of ['GET', 'POST']) {
        const path = `${prefix}/unrouted/path/below/it`;
        unrouted.push({ key: `${method} ${path}`, chain: await ask(method, toUrl(path)) });
      }
    }
    return { routes, unrouted };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
