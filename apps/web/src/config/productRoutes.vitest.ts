import { getProduct } from '@gruenerator/shared/products';
import { expect, it, vi } from 'vitest';

import { routes } from './routes';

// Hoisted above the imports: the instance is resolved when `routes` loads.
vi.hoisted(() => vi.stubEnv('VITE_INSTANCE_ID', 'greendesk-local'));

it('serves exactly the allowlisted paths for Greendesk', () => {
  // Equality in both directions: a typo in the allowlist fails here too.
  expect(routes.map((r) => r.path).sort()).toEqual([...getProduct('greendesk').webPaths!].sort());
});

it('never mounts the Grünerator sidebar', () => {
  expect(routes.every((r) => r.layoutMode === 'noChrome')).toBe(true);
});
