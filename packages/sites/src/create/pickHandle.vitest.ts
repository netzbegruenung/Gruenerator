import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkSubdomain = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ sites: { checkSubdomain } }),
}));

import { pickHandle } from './pickHandle';

/** The addresses other accounts hold. */
function taken(...handles: string[]) {
  checkSubdomain.mockImplementation(({ query }: { query: { subdomain: string } }) =>
    Promise.resolve({ status: 200, body: { available: !handles.includes(query.subdomain) } })
  );
}

beforeEach(() => taken());

describe('pickHandle', () => {
  it('takes the name, then counts up', async () => {
    expect(await pickHandle('anna', [])).toBe('anna');
    expect(await pickHandle('anna', ['anna'])).toBe('anna-2');
    taken('anna-2');
    expect(await pickHandle('anna', ['anna'])).toBe('anna-3');
  });

  it('says what the form is before it counts', async () => {
    expect(await pickHandle('anna', [], 'links')).toBe('anna');
    expect(await pickHandle('anna', ['anna'], 'links')).toBe('anna-links');
    taken('anna-links');
    expect(await pickHandle('anna', ['anna'], 'links')).toBe('anna-links-2');
    expect(await pickHandle('anna', ['anna'], 'karte')).toBe('anna-karte');
  });

  it('keeps the ending when the name is as long as an address may be', async () => {
    const name = 'alexandra-henriette-von-muehle';
    expect(name).toHaveLength(30);
    expect(await pickHandle(name, [name], 'karte')).toBe('alexandra-henriette-von-karte');
    expect(await pickHandle(name, [name, 'alexandra-henriette-von-karte'], 'karte')).toBe(
      'alexandra-henriette-vo-karte-2'
    );
  });

  it('leaves the address to the server when the check cannot be reached', async () => {
    checkSubdomain.mockRejectedValue(new Error('offline'));
    expect(await pickHandle('anna', [])).toBe('anna');
  });
});
