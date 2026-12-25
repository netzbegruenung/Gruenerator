import { getProduct } from '@gruenerator/shared/products';
import { expect, it, vi } from 'vitest';

import { getDirectMenuItems } from '../components/layout/Header/menuData';
import { getToolCatalog } from '../features/global-search/toolCatalog';

import { isAdminOnlyPath } from './adminToolsGate';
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

it('opens the polls to everybody, but not the recordings beside them', () => {
  expect(isAdminOnlyPath('/meetings/termine')).toBe(false);
  expect(getDirectMenuItems().terminumfragen?.path).toBe('/meetings/termine');
  expect(getToolCatalog().map((tool) => tool.path)).toContain('/meetings/termine');
  expect(servesPath('/meetings')).toBe(false);
  expect(servesPath('/meetings/aufnahme-a1b2c3')).toBe(false);
});
