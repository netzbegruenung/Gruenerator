import { getProduct } from '@gruenerator/shared/products';
import { expect, it, vi } from 'vitest';

import { getToolCatalog } from '../features/global-search/toolCatalog';

import { servesPath } from './product';
import { routes } from './routes';

// Hoisted above the imports: the instance is resolved when `routes` loads.
vi.hoisted(() => vi.stubEnv('VITE_INSTANCE_ID', 'greendesk-local'));

it('serves exactly the allowlisted paths for Greendesk', () => {
  // Equality in both directions: a typo in the allowlist fails here too.
  expect(routes.map((r) => r.path).sort()).toEqual([...getProduct('greendesk').webPaths!].sort());
});

it('offers only tools whose page exists', () => {
  const tools = getToolCatalog();
  expect(tools.length).toBeGreaterThan(0);
  expect(tools.filter((tool) => !servesPath(tool.path))).toEqual([]);
});

it('matches route patterns and query strings', () => {
  expect(servesPath('/office/abc?tab=1')).toBe(true);
  expect(servesPath('/chat')).toBe(true);
  expect(servesPath('/workplace?typ=doc')).toBe(false);
  expect(servesPath('/sites')).toBe(false);
});
