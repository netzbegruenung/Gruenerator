import { describe, expect, it, vi } from 'vitest';

const listConnections = vi.fn().mockRejectedValue(new Error('nango down'));

vi.mock('../../config/env.js', () => ({ env: {} }));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin: vi.fn().mockResolvedValue(true) }));
vi.mock('../../config/nango.js', () => ({
  getNango: () => ({ listConnections }),
  HIDDEN_NANGO_PROVIDERS: new Set(),
  ADMIN_ONLY_NANGO_PROVIDERS: new Set(),
  NANGO_PROVIDERS: {},
}));

const { readConnectedCalendars } = await import('./connectedCalendars.js');

const START = new Date('2026-12-28T00:00:00Z');
const END = new Date('2027-01-04T00:00:00Z');

describe('readConnectedCalendars', () => {
  it('reports an outage of Nango when strict', async () => {
    await expect(readConnectedCalendars('u1', START, END, { strict: true })).rejects.toThrow(
      'nango down'
    );
  });

  it('keeps treating it as not connected by default', async () => {
    await expect(readConnectedCalendars('u1', START, END)).resolves.toEqual([]);
  });
});
