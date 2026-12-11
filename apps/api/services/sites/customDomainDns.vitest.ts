import { describe, expect, it } from 'vitest';

import { checkDomainDns, type DnsResolver } from './customDomainDns.js';

const TARGET = 'domains.grsites.de';
const OURS = { v4: ['203.0.113.10'], v6: ['2001:db8::10'] };

function fail(code: string): never {
  throw Object.assign(new Error(code), { code });
}

function resolver(
  zone: Record<string, { a?: string[]; aaaa?: string[]; txt?: string[] } | 'timeout'>
): DnsResolver {
  const entry = (name: string) => {
    const e = zone[name];
    if (e === 'timeout') fail('ETIMEOUT');
    return e ?? fail('ENOTFOUND');
  };
  const pick = (list: string[] | undefined) => (list && list.length ? list : fail('ENODATA'));
  return {
    resolve4: async (n) => pick(entry(n).a),
    resolve6: async (n) => pick(entry(n).aaaa),
    resolveTxt: async (n) => pick(entry(n).txt).map((t) => [t.slice(0, 5), t.slice(5)]),
  };
}

const base = {
  [TARGET]: { a: OURS.v4, aaaa: OURS.v6 },
  '_grsites.www.anna.de': { txt: ['other', 'grsites-verify=tok'] },
};

describe('checkDomainDns', () => {
  it('passes a CNAME onto the target, alias pointing too', async () => {
    const r = resolver({
      ...base,
      'www.anna.de': { a: OURS.v4, aaaa: OURS.v6 },
      'anna.de': { a: OURS.v4 },
    });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: true,
      aliasActive: true,
    });
  });

  it('passes without the alias when only the entered name points at us', async () => {
    const r = resolver({
      ...base,
      'www.anna.de': { a: OURS.v4 },
      'anna.de': { a: ['198.51.100.1'] },
    });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: true,
      aliasActive: false,
    });
  });

  it('wants the token first', async () => {
    const r = resolver({ [TARGET]: base[TARGET], 'www.anna.de': { a: OURS.v4 } });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: false,
      problem: 'txt_missing',
    });
  });

  it('rejects a name that answers some clients elsewhere', async () => {
    const r = resolver({ ...base, 'www.anna.de': { a: OURS.v4, aaaa: ['2001:db8::99'] } });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: false,
      problem: 'not_pointing',
    });
  });

  it('rejects a name without any address', async () => {
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, resolver(base))).toEqual({
      ok: false,
      problem: 'not_pointing',
    });
  });

  it('a timeout is a dns_error, not an answer', async () => {
    const r = resolver({ ...base, 'www.anna.de': 'timeout' });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: false,
      problem: 'dns_error',
    });
  });

  it('a target without addresses is our problem, reported as dns_error', async () => {
    const r = resolver({
      '_grsites.www.anna.de': base['_grsites.www.anna.de'],
      'www.anna.de': { a: OURS.v4 },
    });
    expect(await checkDomainDns('www.anna.de', 'tok', TARGET, r)).toEqual({
      ok: false,
      problem: 'dns_error',
    });
  });
});
