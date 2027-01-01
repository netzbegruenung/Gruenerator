import { readFileSync, writeFileSync } from 'node:fs';

import { getProduct, type ProductId } from '@gruenerator/shared/products';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { traceApp, type TracedApp } from './routes.chainTrace.js';

/**
 * Every route and the middlewares a request passes on its way there, in order.
 *
 * `routes.middlewareChains.txt` is the record. A recorded route that is gone, or
 * that lost, gained or reordered a middleware, fails here: a limiter before the
 * login counts callers by address instead of by person, so the order is behaviour.
 * New routes need no entry; `routes.mountGuard.vitest.ts` checks their access.
 *
 * After a change that is meant: RECORD_CHAINS=1 npx vitest run routes.middlewareChains.vitest.ts
 */
const RECORD = new URL('./routes.middlewareChains.txt', import.meta.url);
const PRODUCT_IDS: readonly ProductId[] = ['gruenerator', 'greendesk'];

const state = vi.hoisted(() => {
  process.env['MCP_SERVER_ENABLED'] = 'true';
  process.env['DISABLE_RATE_LIMITS'] = 'false';
  return { product: 'gruenerator' as ProductId };
});

vi.mock('./config/product.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get CURRENT_PRODUCT() {
    return getProduct(state.product);
  },
}));

vi.mock('./services/schedulePolls/adminOnlyGate.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get SCHEDULE_POLLS_ADMIN_ONLY() {
    return getProduct(state.product).apiPrefixes === null;
  },
}));

// The gates a condition or a factory in routes.ts reaches. Every other handler is
// swapped by traceApp, under its own name.
vi.mock('express-rate-limit', async (importOriginal) => {
  const { limiterLabel, passes } = await import('./routes.chainTrace.js');
  const rateLimit = (options: Record<string, unknown>) => passes(limiterLabel(options));
  return { ...(await importOriginal<object>()), default: rateLimit, rateLimit };
});

vi.mock('./middleware/authMiddleware.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  const actual = await importOriginal<{ default: object }>();
  const gates = {
    requireAuth: passes('requireAuth'),
    optionalAuth: passes('optionalAuth'),
    requireAdmin: passes('requireAdmin'),
  };
  return { ...actual, ...gates, default: { ...actual.default, ...gates } };
});

vi.mock('./middleware/requireAiConsent.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  const gate = passes('requireAiConsent');
  return { ...(await importOriginal<object>()), requireAiConsent: gate, default: gate };
});

vi.mock('./middleware/rateLimitMiddleware.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  return {
    ...(await importOriginal<object>()),
    rateLimitMiddleware: (resource: string, options: object = {}) =>
      passes(`rateLimitMiddleware(${resource} ${JSON.stringify(options)})`),
  };
});

vi.mock('./middleware/jsonBody.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  return {
    ...(await importOriginal<object>()),
    jsonBody: (limit?: string) => passes(`jsonBody(${limit ?? ''})`),
  };
});

vi.mock('./services/earlyAccess/earlyAccess.js', async (importOriginal) => {
  const { passes } = await import('./routes.chainTrace.js');
  return {
    ...(await importOriginal<object>()),
    requireEarlyAccess: (feature: string) => passes(`requireEarlyAccess(${feature})`),
  };
});

type Chains = Record<string, string>;

const REQUEST_CONTEXT = [1, 2, 3, 4].map((n) => `request context ${n}`);

function toChains({ routes, unrouted }: TracedApp): Chains {
  const chains: Chains = {};
  for (const { key, chain } of [...routes, ...unrouted]) {
    const hasContext = REQUEST_CONTEXT.every((label, index) => chain[index] === label);
    const gates = hasContext
      ? chain.slice(REQUEST_CONTEXT.length)
      : ['(no request context)', ...chain];
    // Two routes on the same method and path: the second one only answers what
    // the first one passes on.
    let name = key;
    for (let n = 2; name in chains; n++) name = `${key} (${n})`;
    chains[name] = gates.join(' > ') || '(nothing)';
  }
  return chains;
}

const NOT_MOUNTED = '(not mounted)';
const sectionTitle = (product: ProductId): string => `# ${product}`;

/** The Grünerator in full; of every other product only what differs from it. */
function serialize(all: Record<ProductId, Chains>): string {
  const base = all.gruenerator;
  return PRODUCT_IDS.map((product) => {
    const keys = [...new Set([...Object.keys(base), ...Object.keys(all[product])])];
    const lines = keys
      .map((key) => [key, all[product][key] ?? NOT_MOUNTED] as const)
      .filter(([key, chain]) => product === 'gruenerator' || chain !== base[key])
      .map(([key, chain]) => `${key}: ${chain}`);
    return [sectionTitle(product), ...lines, ''].join('\n');
  }).join('\n');
}

function parse(record: string): Record<ProductId, Chains> {
  const result: Record<ProductId, Chains> = { gruenerator: {}, greendesk: {} };
  let current: Chains = {};
  for (const line of record.split('\n')) {
    const product = PRODUCT_IDS.find((id) => line === sectionTitle(id));
    if (product) {
      current = product === 'gruenerator' ? {} : { ...result.gruenerator };
      result[product] = current;
      continue;
    }
    const split = line.indexOf(': ');
    if (split > 0) current[line.slice(0, split)] = line.slice(split + 2);
  }
  return result;
}

describe('the middlewares in front of every route', () => {
  const now: Record<ProductId, Chains> = { gruenerator: {}, greendesk: {} };

  beforeAll(async () => {
    const { setupRoutes } = await import('./routes.js');
    for (const product of PRODUCT_IDS) {
      state.product = product;
      now[product] = toChains(await traceApp(setupRoutes));
    }
    if (process.env['RECORD_CHAINS']) writeFileSync(RECORD, serialize(now));
  }, 240_000);

  it.each(PRODUCT_IDS)('are the recorded ones: %s', (product) => {
    const recorded = parse(readFileSync(RECORD, 'utf8'))[product];
    expect(Object.keys(recorded).length).toBeGreaterThan(1000);

    const current = Object.fromEntries(
      Object.keys(recorded).map((key) => [key, now[product][key] ?? NOT_MOUNTED])
    );
    expect(current).toEqual(recorded);
  });
});
