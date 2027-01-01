/**
 * Katalog (`MODEL_OPTIONS`, geht in Web und Mobile), Modellwähler der API
 * (`AVAILABLE_MODELS`) und die Routen sagen dasselbe — der Katalog liest die
 * Routen, der Test hält das fest. Dazu die F0-Seite: ein gespeicherter Agent
 * mit einem früheren Primär seiner Stufe findet die Stufe weiter.
 */
import {
  MODEL_OPTIONS,
  TIER_ROUTES,
  tierIdForStoredModel,
  type TierRouteId,
} from '@gruenerator/core/models';
import { describe, expect, it } from 'vitest';

import { AVAILABLE_MODELS, resolveModelTuple } from '../../../routes/chat/agents/providers.js';

const TIER_IDS = Object.keys(TIER_ROUTES) as TierRouteId[];

describe('the catalog reads the tier routes', () => {
  it.each(TIER_IDS)('%s: catalog model and provider are the route primary', (id) => {
    const option = MODEL_OPTIONS.find((m) => m.modality === 'text' && m.id === id);
    expect(option, id).toBeDefined();
    if (option?.modality !== 'text') return;
    expect(option.model).toBe(TIER_ROUTES[id].model);
    expect(option.provider).toBe(TIER_ROUTES[id].provider);
  });

  it.each(TIER_IDS)('%s: the picker lane serves the same target and window', (id) => {
    expect(AVAILABLE_MODELS[id]).toMatchObject({
      provider: TIER_ROUTES[id].provider,
      model: TIER_ROUTES[id].model,
      contextWindow: TIER_ROUTES[id].contextWindow,
    });
  });

  it.each(TIER_IDS)('%s: the stream fallback is the route stream fallback', async (id) => {
    const route = TIER_ROUTES[id];
    const want = ('streamFallback' in route && route.streamFallback) || route.fallback[0];
    const tuple = await resolveModelTuple(id, 'test');
    expect(tuple?.sibling).toMatchObject({ provider: want.provider, model: want.model });
  });

  it('Mittel is served on Melious `:balanced` — the catalog no longer says Cortecs', () => {
    const medium = MODEL_OPTIONS.find((m) => m.id === 'gruenerator-medium');
    expect(medium).toMatchObject({ provider: 'melious', model: 'gemma-4-31b:balanced' });
  });
});

describe('stored agents (F0) keep finding their tier', () => {
  // Pairs as saved by earlier catalogs and by the contract default. This
  // fixture only grows: removing a pair orphans every agent that holds it.
  const KNOWN_STORED: [string, string, TierRouteId][] = [
    ['mistral-large-4', 'mistral', 'gruenerator-ultra'],
    ['mistral-medium-2604', 'mistral', 'gruenerator-ultra'],
    ['mistral-large-latest', 'mistral', 'gruenerator-ultra'],
    ['mistral-5-flash', 'mistral', 'gruenerator-ultra'],
    ['mistral-5-nano', 'mistral', 'gruenerator-speed'],
    ['gemma-4-31b-it', 'cortecs', 'gruenerator-medium'],
    ['gemma4-31b', 'regolo', 'gruenerator-medium'],
    ['gemma-4-31b:balanced', 'melious', 'gruenerator-medium'],
    ['mistral-small-3.2-24b-instruct-2506', 'cortecs', 'gruenerator-small'],
    ['gemma-4-31b:eco', 'melious', 'gruenerator-small'],
    ['deepseek-v4.1-flash', 'melious', 'gruenerator-panda'],
  ];

  it.each(KNOWN_STORED)('%s / %s belongs to %s', (model, provider, tier) => {
    expect(tierIdForStoredModel(model, provider)).toBe(tier);
  });

  it('an unknown pair belongs to no tier', () => {
    expect(tierIdForStoredModel('nope', 'mistral')).toBeNull();
  });

  it('no pair belongs to two tiers', () => {
    const seen = new Map<string, TierRouteId>();
    for (const id of TIER_IDS) {
      const route = TIER_ROUTES[id];
      for (const ref of [route, ...route.formerModels]) {
        const key = `${ref.provider}/${ref.model}`;
        expect(seen.get(key) ?? id, key).toBe(id);
        seen.set(key, id);
      }
    }
  });
});
