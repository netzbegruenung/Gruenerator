import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/env.js', () => ({
  env: {
    SITES_HOST: 'grsites.de',
    SITES_CUSTOM_DOMAIN_TARGET: 'grsites.de',
    PRIMARY_DOMAIN: 'gruenerator.eu',
    BASE_URL: 'https://api.gruenerator.eu',
  },
}));

const { buildZoneRecords, sellableTld, statusAfterPayment, tldsFor, toAutoDnsContact } =
  await import('./domainOrders.js');

describe('buildZoneRecords', () => {
  it('points apex and www at every target address and adds the TXT proof relative to the zone', () => {
    expect(
      buildZoneRecords(
        ['203.0.113.10', '2001:db8::1'],
        '_grsites.anna.de',
        'grsites-verify=tok',
        'anna.de'
      )
    ).toEqual([
      { name: '', type: 'A', value: '203.0.113.10', ttl: 3600 },
      { name: 'www', type: 'A', value: '203.0.113.10', ttl: 3600 },
      { name: '', type: 'AAAA', value: '2001:db8::1', ttl: 3600 },
      { name: 'www', type: 'AAAA', value: '2001:db8::1', ttl: 3600 },
      { name: '_grsites', type: 'TXT', value: 'grsites-verify=tok', ttl: 3600 },
    ]);
  });
});

describe('statusAfterPayment', () => {
  it('moves on paid, closes on a dead payment, waits otherwise', () => {
    expect(statusAfterPayment('paid')).toBe('paid');
    for (const dead of ['canceled', 'expired', 'failed'] as const) {
      expect(statusAfterPayment(dead)).toBe('cancelled');
    }
    for (const waiting of ['open', 'pending', 'authorized'] as const) {
      expect(statusAfterPayment(waiting)).toBeNull();
    }
  });
});

describe('sellableTld', () => {
  it('sells only names directly under a TLD we offer', () => {
    expect(sellableTld('anna.de')).toBe('de');
    expect(sellableTld('anna.at')).toBe('at');
    expect(sellableTld('www.anna.de')).toBeNull();
    expect(sellableTld('gruene-graz.or.at')).toBeNull();
    expect(sellableTld('anna.com')).toBeNull();
  });
});

describe('tldsFor', () => {
  it('offers .at first in Austria and no .at in Germany', () => {
    expect(tldsFor('de-AT')[0]).toBe('at');
    expect(tldsFor('de-DE')).toEqual(['de', 'eu']);
  });
});

describe('toAutoDnsContact', () => {
  it('maps the owner onto an AutoDNS handle and keeps the phone digits only', () => {
    expect(
      toAutoDnsContact({
        type: 'organization',
        first_name: 'Anna',
        last_name: 'Müller',
        organization: 'Grüne KV Musterstadt',
        street: 'Hauptstr. 1',
        postal_code: '10115',
        city: 'Berlin',
        country: 'DE',
        email: 'kv@example.org',
        phone: '+49 30/123-4567',
      })
    ).toEqual({
      type: 'ORG',
      fname: 'Anna',
      lname: 'Müller',
      organization: 'Grüne KV Musterstadt',
      address: ['Hauptstr. 1'],
      pcode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'kv@example.org',
      phone: '+49301234567',
    });
  });
});
