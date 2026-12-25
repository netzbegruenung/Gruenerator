import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../config/env.js', () => ({ env: {} }));

const { createAutoDnsClient, RegistrarUnavailableError } = await import('./autodns.js');

const config = {
  url: 'https://api.demo.autodns.com/v1',
  user: 'u',
  password: 'p',
  context: '1',
  nameServers: ['a.ns14.net', 'b.ns14.net'],
  techContactId: '99',
};

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('AutoDNS client', () => {
  it('sends Basic auth, the context header and a User-Agent, and reads availability', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      answer(200, {
        status: { type: 'SUCCESS' },
        data: [
          { domain: 'anna.de', services: { whois: { data: { status: 'FREE' } } } },
          { domain: 'anna.eu', services: { whois: { data: { status: 'ASSIGNED' } } } },
        ],
      })
    );
    const free = await createAutoDnsClient(config, fetcher).availability(['anna.de', 'anna.eu']);
    expect(free).toEqual(
      new Map([
        ['anna.de', true],
        ['anna.eu', false],
      ])
    );
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.demo.autodns.com/v1/domainstudio');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from('u:p').toString('base64')}`);
    expect(headers['X-Domainrobot-Context']).toBe('1');
    expect(headers['User-Agent']).toBeTruthy();
    expect(JSON.parse(String(init.body))).toMatchObject({
      searchToken: 'anna',
      sources: { initial: { services: ['WHOIS'], tlds: ['de', 'eu'] } },
    });
  });

  it('turns 5xx and network errors into RegistrarUnavailableError, ERROR into a plain error', async () => {
    const down = createAutoDnsClient(config, vi.fn().mockResolvedValue(answer(503, {})));
    await expect(down.createZone('anna.de', [])).rejects.toBeInstanceOf(RegistrarUnavailableError);
    const offline = createAutoDnsClient(config, vi.fn().mockRejectedValue(new Error('ECONNRESET')));
    await expect(offline.createZone('anna.de', [])).rejects.toBeInstanceOf(
      RegistrarUnavailableError
    );
    const refused = createAutoDnsClient(
      config,
      vi
        .fn()
        .mockResolvedValue(answer(400, { status: { type: 'ERROR', code: 'E0201', text: 'x' } }))
    );
    const error = await refused.createZone('anna.de', []).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(RegistrarUnavailableError);
    expect(String(error)).toContain('E0201');
  });

  it('domain info is null while the domain does not exist yet', async () => {
    const client = createAutoDnsClient(
      config,
      vi.fn().mockResolvedValue(answer(404, { status: { type: 'ERROR', code: 'E0105' } }))
    );
    expect(await client.domainInfo('anna.de')).toBeNull();
  });

  it('domain create names owner as owner-c/admin-c and our handle as tech-c/zone-c', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(answer(200, { status: { type: 'NOTIFY', code: 'N0101' }, data: [] }));
    await createAutoDnsClient(config, fetcher).createDomain('anna.de', '42');
    expect(
      JSON.parse(String((fetcher.mock.calls[0] as [string, RequestInit])[1].body))
    ).toMatchObject({
      name: 'anna.de',
      ownerc: { id: '42' },
      adminc: { id: '42' },
      techc: { id: '99' },
      zonec: { id: '99' },
      nameServers: [{ name: 'a.ns14.net' }, { name: 'b.ns14.net' }],
    });
  });

  it('cancels at expiry and reads the AuthInfo from the domain after creating it', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(answer(200, { status: { type: 'NOTIFY', code: 'N0103101' } }))
      .mockResolvedValueOnce(answer(200, { status: { type: 'SUCCESS', code: 'S0113001' } }))
      .mockResolvedValueOnce(
        answer(200, {
          status: { type: 'SUCCESS' },
          data: [{ name: 'anna.de', registrarStatus: 'ACTIVE', authInfo: 'Xy7-secret' }],
        })
      );
    const client = createAutoDnsClient(config, fetcher);
    await client.cancelAtExpiry('anna.de');
    expect(await client.createAuthCode('anna.de')).toBe('Xy7-secret');
    const calls = fetcher.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0]![0]).toBe('https://api.demo.autodns.com/v1/domain/anna.de/cancelation');
    expect(JSON.parse(String(calls[0]![1].body))).toMatchObject({
      type: 'DELETE',
      execution: 'EXPIRE',
    });
    expect(calls[1]![0]).toBe('https://api.demo.autodns.com/v1/domain/anna.de/_authinfo1');
    expect(calls[1]![1].method).toBe('POST');
    expect(calls[2]![1].method).toBe('GET');
  });
});
