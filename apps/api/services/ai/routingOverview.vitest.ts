/**
 * Die Übersicht liest die echten Routing-Tabellen. Gemockt sind nur die
 * Schlüssel: welcher Anbieter auf dieser Instanz konfiguriert ist.
 */
import { modelRoutingResponseSchema } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const configured = new Set<string>();
vi.mock('./providerInstances.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./providerInstances.js')>()),
  isProviderConfigured: (p: string) => configured.has(p),
}));

import { HETZNER_BIENENELFE, MISTRAL_5_FLASH } from './models.js';
import { buildRoutingOverview } from './routingOverview.js';

const ALL = ['mistral', 'melious', 'cortecs', 'greenpt', 'hetzner'];

beforeEach(() => {
  configured.clear();
  for (const p of ALL) configured.add(p);
});

function tier(res: ReturnType<typeof buildRoutingOverview>, id: string) {
  return res.tiers.find((t) => t.modelId === id);
}

describe('buildRoutingOverview', () => {
  it('passes the wire schema', () => {
    const res = buildRoutingOverview({
      visibleModelIds: new Set(['gruenerator-ultra', 'gruenerator-test']),
      imageModel: 'flux-pro',
    });
    expect(modelRoutingResponseSchema.safeParse(res).success).toBe(true);
  });

  it('lists only the tiers the account may see, Ausgewogen always', () => {
    const res = buildRoutingOverview({
      visibleModelIds: new Set(['gruenerator-ultra']),
      imageModel: 'flux-pro',
    });
    expect(res.tiers.map((t) => t.modelId)).toEqual(['auto', 'gruenerator-ultra']);
  });

  it('starts each tier on its own model', () => {
    const res = buildRoutingOverview({
      visibleModelIds: new Set(['gruenerator-ultra', 'gruenerator-test']),
      imageModel: 'flux-pro',
    });
    expect(tier(res, 'gruenerator-ultra')?.steps[0]).toEqual({
      provider: MISTRAL_5_FLASH.provider,
      model: MISTRAL_5_FLASH.model,
    });
    expect(tier(res, 'gruenerator-test')?.steps[0]).toEqual({
      provider: HETZNER_BIENENELFE.provider,
      model: HETZNER_BIENENELFE.model,
    });
  });

  it('leaves out a provider without a key on this instance', () => {
    configured.delete('hetzner');
    configured.delete('greenpt');
    const res = buildRoutingOverview({
      visibleModelIds: new Set(['gruenerator-test']),
      imageModel: 'flux-pro',
    });
    const providers = [...res.tiers, ...res.features].flatMap((r) =>
      r.steps.map((s) => s.provider)
    );
    expect(providers).not.toContain('hetzner');
    expect(providers).not.toContain('greenpt');
    expect(res.features.find((f) => f.id === 'reranking')?.steps).toEqual([]);
  });

  it('names no step twice in a chain', () => {
    const res = buildRoutingOverview({
      visibleModelIds: new Set(['gruenerator-small', 'gruenerator-ultra']),
      imageModel: 'regolo-image',
    });
    for (const row of [...res.tiers, ...res.features]) {
      const keys = row.steps.map((s) => `${s.provider}/${s.model}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(res.features.find((f) => f.id === 'bilder')?.steps[0]?.provider).toBe('melious');
  });
});
