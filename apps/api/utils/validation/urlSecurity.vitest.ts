/**
 * The SSRF guard in front of every user-supplied URL.
 *
 * The DNS branch is the part that used to be decidable by luck: it read a
 * single address out of the resolver, so a hostname with one public and one
 * private record passed or failed depending on which record came back first —
 * while the socket afterwards could still take the private one.
 */

import { createServer } from 'http';
import { type AddressInfo } from 'net';

import { describe, it, expect, vi, beforeEach } from 'vitest';

type LookupRecord = { address: string; family: number };

const lookupRecords = vi.fn<() => LookupRecord[]>();

vi.mock('dns', () => ({
  lookup: (
    _hostname: string,
    _options: unknown,
    cb: (err: Error | null, addresses?: LookupRecord[]) => void
  ) => {
    try {
      cb(null, lookupRecords());
    } catch (err) {
      cb(err as Error);
    }
  },
}));

const { validateUrlForFetch, validateUrlSync, isPrivateAddress, safeFetch, guardedFetch } =
  await import('./urlSecurity.js');

beforeEach(() => {
  lookupRecords.mockReset();
  lookupRecords.mockReturnValue([{ address: '93.184.216.34', family: 4 }]);
});

describe('validateUrlForFetch — DNS records', () => {
  it('accepts a host whose records are all public', async () => {
    lookupRecords.mockReturnValue([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
    ]);

    await expect(validateUrlForFetch('https://example.com/a')).resolves.toMatchObject({
      isValid: true,
    });
  });

  it('rejects when any record is private, not just the first', async () => {
    lookupRecords.mockReturnValue([
      { address: '93.184.216.34', family: 4 },
      { address: '169.254.169.254', family: 4 },
    ]);

    await expect(validateUrlForFetch('https://rebind.example/a')).resolves.toMatchObject({
      isValid: false,
      error: 'Host resolves to private IP address',
    });
  });

  it('rejects an IPv4-mapped private address in an AAAA record', async () => {
    lookupRecords.mockReturnValue([{ address: '::ffff:169.254.169.254', family: 6 }]);

    await expect(validateUrlForFetch('https://mapped.example/a')).resolves.toMatchObject({
      isValid: false,
    });
  });

  it('rejects a host that resolves to nothing', async () => {
    lookupRecords.mockReturnValue([]);

    await expect(validateUrlForFetch('https://void.example/a')).resolves.toMatchObject({
      isValid: false,
      error: 'DNS lookup failed for host',
    });
  });

  it('rejects a host whose lookup fails', async () => {
    lookupRecords.mockImplementation(() => {
      throw new Error('ENOTFOUND');
    });

    await expect(validateUrlForFetch('https://nx.example/a')).resolves.toMatchObject({
      isValid: false,
      error: 'DNS lookup failed for host',
    });
  });
});

describe('validateUrlForFetch — checks that need no resolver', () => {
  it.each([
    ['http://localhost/x', 'Localhost and internal hosts are not allowed'],
    ['http://169.254.169.254/latest/meta-data', 'Localhost and internal hosts are not allowed'],
    ['http://10.0.0.5/admin', 'Private IP addresses are not allowed'],
    ['file:///etc/passwd', 'Protocol file: is not allowed'],
  ])('rejects %s', async (url, error) => {
    await expect(validateUrlForFetch(url)).resolves.toMatchObject({ isValid: false, error });
  });
});

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1', // carrier-grade NAT, both ends
    '100.127.255.255',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fd12::1', // unique local fc00::/7 beyond the literal fc00:/fd00: prefixes
    'fc00::1',
    'fc01::1',
    'FD12:0:0::1',
    'fe80::1',
    'fe90::1', // link-local fe80::/10 beyond the literal fe80: prefix
    'fe80::1%eth0',
    'fec0::1',
    'ff02::1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe', // IPv4-mapped in hex
    '::ffff:7f00:1',
    '64:ff9b::a9fe:a9fe', // NAT64 of a private IPv4 address
    '64:ff9b::10.0.0.1',
  ])('%s is private', (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each([
    '93.184.216.34',
    '8.8.8.8',
    '100.63.255.255',
    '100.128.0.1',
    '2606:2800:220:1:248:1893:25c8:1946',
    '2001:4860:4860::8888',
    '::ffff:808:808',
    '64:ff9b::808:808', // NAT64 of a public IPv4 address
    'example.com',
  ])('%s is public', (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe('validateUrlForFetch — IPv6 literals', () => {
  it.each(['http://[fd12::1]/', 'http://[fe90::1]/', 'http://[::]/', 'http://[::ffff:a9fe:a9fe]/'])(
    'rejects %s without asking DNS',
    async (url) => {
      await expect(validateUrlForFetch(url)).resolves.toMatchObject({
        isValid: false,
        error: 'Private IP addresses are not allowed',
      });
      await expect(validateUrlForFetch(url, { skipDnsCheck: true })).resolves.toMatchObject({
        isValid: false,
      });
      expect(validateUrlSync(url)).toMatchObject({ isValid: false });
      expect(lookupRecords).not.toHaveBeenCalled();
    }
  );

  it('accepts a public IPv6 literal without asking DNS', async () => {
    await expect(validateUrlForFetch('http://[2001:4860:4860::8888]/')).resolves.toMatchObject({
      isValid: true,
    });
    expect(lookupRecords).not.toHaveBeenCalled();
  });

  it('rejects a CGNAT IPv4 literal', async () => {
    await expect(validateUrlForFetch('http://100.64.0.1/')).resolves.toMatchObject({
      isValid: false,
      error: 'Private IP addresses are not allowed',
    });
  });
});

describe('safeFetch — DNS rebinding', () => {
  it('refuses the socket when the name turns private after validation', async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits++;
      res.end('internal');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    // First answer is the validator's, second is the one the socket would use.
    lookupRecords
      .mockReturnValueOnce([{ address: '93.184.216.34', family: 4 }])
      .mockReturnValueOnce([{ address: '127.0.0.1', family: 4 }]);

    try {
      await expect(safeFetch(`http://rebind.example:${port}/`)).rejects.toMatchObject({
        cause: { message: expect.stringContaining('private address 127.0.0.1') },
      });
      expect(hits).toBe(0);
    } finally {
      server.close();
    }
  });
});

describe('safeFetch — response type', () => {
  // The MCP SDK parses OAuth errors with `input instanceof Response`. undici's
  // own Response class fails that test, and the SDK then read the body as the
  // string "[object Response]" — every provider error came out as garbage.
  it('returns a global Response with status, body and url intact', async () => {
    const server = createServer((_req, res) => {
      res.statusCode = 400;
      res.setHeader('content-type', 'application/json');
      res.end('{"error":"invalid_redirect_uri"}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    try {
      const url = `http://127.0.0.1:${port}/register`;
      const response = await safeFetch(url, {}, { allowPrivateIPs: true });
      expect(response).toBeInstanceOf(Response);
      expect(response.status).toBe(400);
      expect(response.url).toBe(url);
      await expect(response.json()).resolves.toEqual({ error: 'invalid_redirect_uri' });
    } finally {
      server.close();
    }
  });
});

describe('guardedFetch', () => {
  async function listen(handler: Parameters<typeof createServer>[1]) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { server, port };
  }

  it('refuses a name that resolves to a private address at connect time', async () => {
    let hits = 0;
    const { server, port } = await listen((_req, res) => {
      hits++;
      res.end('internal');
    });
    lookupRecords.mockReturnValue([{ address: '127.0.0.1', family: 4 }]);
    try {
      await expect(guardedFetch(`http://rebind.example:${port}/`)).rejects.toMatchObject({
        cause: { message: expect.stringContaining('private address 127.0.0.1') },
      });
      expect(lookupRecords).toHaveBeenCalledTimes(1);
      expect(hits).toBe(0);
    } finally {
      server.close();
    }
  });

  it('refuses a private IP literal, which never reaches the resolver', async () => {
    await expect(guardedFetch('http://169.254.169.254/')).rejects.toThrow('URL validation failed');
  });

  it('hands a redirect back instead of following it', async () => {
    const paths: string[] = [];
    const { server, port } = await listen((req, res) => {
      paths.push(req.url ?? '');
      res.writeHead(302, { location: '/next' }).end();
    });
    try {
      const url = `http://127.0.0.1:${port}/start`;
      const response = await guardedFetch(url, {}, { allowPrivateIPs: true });
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/next');
      expect(paths).toEqual(['/start']);
    } finally {
      server.close();
    }
  });

  it('streams the body and honours the abort signal, sending the headers given', async () => {
    let auth: string | undefined;
    const { server, port } = await listen((req, res) => {
      auth = req.headers.authorization;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: one\n\n');
    });
    const controller = new AbortController();
    try {
      const response = await guardedFetch(
        `http://127.0.0.1:${port}/`,
        { headers: new Headers({ Authorization: 'Bearer t' }), signal: controller.signal },
        { allowPrivateIPs: true }
      );
      const reader = response.body!.getReader();
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toBe('data: one\n\n');
      expect(auth).toBe('Bearer t');
      controller.abort();
      await expect(reader.read()).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
