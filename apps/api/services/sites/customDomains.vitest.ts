import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/env.js', () => ({
  env: {
    SITES_HOST: 'grsites.de',
    SITES_CUSTOM_DOMAIN_TARGET: 'domains.grsites.de',
    PRIMARY_DOMAIN: 'gruenerator.eu',
    BASE_URL: 'https://api.gruenerator.de',
  },
}));

const { isOwnDomain, nextDomainState } = await import('./customDomains.js');

const NOW = new Date('2026-12-11T10:00:00Z');
const EARLIER = new Date('2026-12-01T10:00:00Z');

describe('nextDomainState', () => {
  it('a passing check activates and stamps verified_at once', () => {
    expect(
      nextDomainState(
        { status: 'pending', verified_at: null, alias_active: false },
        { ok: true, aliasActive: true },
        NOW
      )
    ).toEqual({
      status: 'active',
      problem: null,
      alias_active: true,
      verified_at: NOW,
      last_checked_at: NOW,
    });
    expect(
      nextDomainState(
        { status: 'active', verified_at: EARLIER, alias_active: true },
        { ok: true, aliasActive: true },
        NOW
      ).verified_at
    ).toBe(EARLIER);
  });

  it('an active domain whose records went away fails and loses its alias', () => {
    expect(
      nextDomainState(
        { status: 'active', verified_at: EARLIER, alias_active: true },
        { ok: false, problem: 'txt_missing' },
        NOW
      )
    ).toMatchObject({ status: 'failed', problem: 'txt_missing', alias_active: false });
  });

  it('a dns_error never changes the state', () => {
    expect(
      nextDomainState(
        { status: 'active', verified_at: EARLIER, alias_active: true },
        { ok: false, problem: 'dns_error' },
        NOW
      )
    ).toMatchObject({ status: 'active', problem: 'dns_error', alias_active: true });
  });

  it('a pending domain stays pending until it passes', () => {
    expect(
      nextDomainState(
        { status: 'pending', verified_at: null, alias_active: false },
        { ok: false, problem: 'not_pointing' },
        NOW
      ).status
    ).toBe('pending');
  });
});

describe('isOwnDomain', () => {
  it.each([
    'grsites.de',
    'www.grsites.de',
    'domains.grsites.de',
    'x.gruenerator.eu',
    'gruenerator.de',
  ])('blocks %s', (host) => expect(isOwnDomain(host)).toBe(true));

  it.each(['www.anna.de', 'grsites.de.example.org', 'gruenerator.example'])('allows %s', (host) =>
    expect(isOwnDomain(host)).toBe(false)
  );
});
