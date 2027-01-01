/**
 * One turn searches several collections with the same query at the same time.
 * Each search asked for the query embedding before the first answer was in the
 * cache, so every one of them paid for its own request. They share one now.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCachedEmbedding = vi.fn();
const cacheEmbedding = vi.fn();
const generateEmbedding = vi.fn();

vi.mock('./embeddingCache.js', () => ({
  embeddingCache: { getCachedEmbedding, cacheEmbedding },
}));

vi.mock('./MistralEmbeddingClient.js', () => ({
  default: class {
    generateEmbedding = generateEmbedding;
  },
}));

const { MistralEmbeddingService } = await import('./MistralEmbeddingService.js');

/** A request the test finishes by hand, so two callers can overlap. */
function deferred() {
  let resolve!: (value: number[]) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<number[]>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  getCachedEmbedding.mockReset().mockResolvedValue(null);
  cacheEmbedding.mockReset().mockResolvedValue(true);
  generateEmbedding.mockReset();
});

describe('generateQueryEmbedding — concurrent requests for one query', () => {
  it('sends one request and gives every caller its result', async () => {
    const request = deferred();
    generateEmbedding.mockReturnValue(request.promise);
    const service = new MistralEmbeddingService();

    const first = service.generateQueryEmbedding('Radverkehr in Köln');
    const second = service.generateQueryEmbedding('Radverkehr in Köln');
    const third = service.generateQueryEmbedding('Radverkehr in Köln');
    request.resolve([0.1, 0.2]);

    expect(await Promise.all([first, second, third])).toEqual([
      [0.1, 0.2],
      [0.1, 0.2],
      [0.1, 0.2],
    ]);
    expect(generateEmbedding).toHaveBeenCalledTimes(1);
    expect(cacheEmbedding).toHaveBeenCalledTimes(1);
  });

  it('does not share a request between different queries', async () => {
    generateEmbedding.mockResolvedValueOnce([1]).mockResolvedValueOnce([2]);
    const service = new MistralEmbeddingService();

    const results = await Promise.all([
      service.generateQueryEmbedding('Radverkehr'),
      service.generateQueryEmbedding('Wohnungsbau'),
    ]);

    expect(results).toEqual([[1], [2]]);
    expect(generateEmbedding).toHaveBeenCalledTimes(2);
  });

  it('fails every waiting caller, then asks again on the next call', async () => {
    const request = deferred();
    generateEmbedding.mockReturnValueOnce(request.promise).mockResolvedValueOnce([0.3]);
    const service = new MistralEmbeddingService();

    const first = service.generateQueryEmbedding('Radverkehr');
    const second = service.generateQueryEmbedding('Radverkehr');
    request.reject(new Error('503'));

    await expect(first).rejects.toThrow('503');
    await expect(second).rejects.toThrow('503');

    // A failed request must not stay behind as the answer for this query.
    expect(await service.generateQueryEmbedding('Radverkehr')).toEqual([0.3]);
    expect(generateEmbedding).toHaveBeenCalledTimes(2);
  });

  it('serves a cached query without a request', async () => {
    getCachedEmbedding.mockResolvedValue([0.9]);
    const service = new MistralEmbeddingService();

    expect(await service.generateQueryEmbedding('Radverkehr')).toEqual([0.9]);
    expect(generateEmbedding).not.toHaveBeenCalled();
  });
});
