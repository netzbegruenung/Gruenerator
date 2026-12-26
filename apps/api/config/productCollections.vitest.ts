import { getProduct } from '@gruenerator/shared/products';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('a product without system collections', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('PRODUCT', 'greendesk');
    vi.stubEnv('INSTANCE_ID', 'greendesk');
    vi.stubEnv('PRIMARY_DOMAIN', 'desk.example');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('knows none', async () => {
    const { SYSTEM_COLLECTIONS } = await import('./systemCollectionsConfig.js');
    const { COLLECTION_MAP } = await import('./collectionMap.js');
    expect(Object.keys(SYSTEM_COLLECTIONS)).toEqual([]);
    expect(COLLECTION_MAP).toEqual({});
  });

  it('resolves no system notebook', async () => {
    const gate = await import('./notebookCollectionMap.js');
    expect(gate.NOTEBOOK_GATE.isResolvable('gruene-notebook')).toBe(false);
    expect(gate.getImplicitSearchCollectionIds()).toEqual([]);
  });

  it('finds no agent-only collection', async () => {
    const { getSystemCollectionConfig } = await import('./systemCollectionsConfig.js');
    expect(getSystemCollectionConfig('gruene-at')).toBeUndefined();
  });

  it('loads only the universal agent', async () => {
    const { getAgent } = await import('../routes/chat/agents/agentLoader.js');
    expect(await getAgent('gruenerator-antrag')).toBeUndefined();
    expect((await getAgent('gruenerator-universal'))?.systemRole).toContain('Greendesk');
    // Cold import of the whole agent catalogue.
  }, 30_000);
});

describe('the Grünerator', () => {
  it('keeps its collections', async () => {
    const { systemCollectionsFor } = await import('./systemCollectionsConfig.js');
    expect(Object.keys(systemCollectionsFor(getProduct('gruenerator'))).length).toBeGreaterThan(20);
  });
});
