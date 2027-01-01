/**
 * InterNetX AutoDNS JSON API: the calls a domain purchase needs, nothing more.
 *
 * Auth is Basic plus the `X-Domainrobot-Context` header (live 4, demo 1); a User-Agent is
 * mandatory. AutoDNS allows 3 requests per second and IP, so calls are spaced out here.
 * Every answer carries `status.type` (SUCCESS, NOTIFY = accepted and still running, ERROR).
 * Docs: https://help.internetx.com/display/APIXMLEN
 */
import { z } from 'zod';

import { env } from '../../../config/env.js';

export class RegistrarUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistrarUnavailableError';
  }
}

export interface AutoDnsConfig {
  url: string;
  user: string;
  password: string;
  context: string;
  nameServers: string[];
  techContactId: string;
}

export function autoDnsConfig(): AutoDnsConfig | null {
  const nameServers = (env.AUTODNS_NAMESERVERS ?? '')
    .split(',')
    .map((ns) => ns.trim())
    .filter(Boolean);
  if (
    !env.AUTODNS_URL ||
    !env.AUTODNS_USER ||
    !env.AUTODNS_PASSWORD ||
    !env.AUTODNS_CONTEXT ||
    !env.AUTODNS_TECH_CONTACT_ID ||
    nameServers.length === 0
  ) {
    return null;
  }
  return {
    url: env.AUTODNS_URL.replace(/\/$/, ''),
    user: env.AUTODNS_USER,
    password: env.AUTODNS_PASSWORD,
    context: env.AUTODNS_CONTEXT,
    nameServers,
    techContactId: env.AUTODNS_TECH_CONTACT_ID,
  };
}

const statusSchema = z.object({
  code: z.string().optional(),
  text: z.string().optional(),
  type: z.enum(['SUCCESS', 'NOTIFY', 'ERROR']),
});

const envelopeSchema = z.object({
  status: statusSchema,
  data: z.array(z.unknown()).optional(),
  messages: z.array(z.object({ text: z.string().optional() }).passthrough()).optional(),
});

const MIN_GAP_MS = 350;
let nextSlot = 0;

async function spaced(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + MIN_GAP_MS;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface AutoDnsClient {
  /** Which of the names can be registered right now (Domain Studio, WHOIS service). */
  availability(names: string[]): Promise<Map<string, boolean>>;
  createContact(contact: AutoDnsContact): Promise<string>;
  createZone(origin: string, records: ZoneRecord[]): Promise<void>;
  /** Starts the registration; the registry answers later (status NOTIFY). */
  createDomain(name: string, ownerContactId: string): Promise<void>;
  /** null while the domain is not (yet) in the account. */
  domainInfo(name: string): Promise<{ active: boolean; payable: string | null } | null>;
  /** Cancels at the end of the term (type DELETE, execution EXPIRE); AutoDNS won't renew it. */
  cancelAtExpiry(name: string): Promise<void>;
  /** Creates an AuthInfo1 for moving the domain away and answers it. */
  createAuthCode(name: string): Promise<string>;
}

export interface AutoDnsContact {
  type: 'PERSON' | 'ORG';
  fname: string;
  lname: string;
  organization?: string;
  address: string[];
  pcode: string;
  city: string;
  country: string;
  email: string;
  phone: string;
}

export interface ZoneRecord {
  /** Relative to the origin, '' for the apex. */
  name: string;
  type: 'A' | 'AAAA' | 'TXT';
  value: string;
  ttl: number;
}

const domainStudioItemSchema = z
  .object({
    domain: z.string(),
    services: z
      .object({
        whois: z.object({ data: z.object({ status: z.string() }).passthrough() }).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const domainInfoSchema = z
  .object({
    name: z.string(),
    registrarStatus: z.string().optional(),
    payable: z.string().optional(),
    authInfo: z.string().optional(),
  })
  .passthrough();

const contactSchema = z.object({ id: z.union([z.number(), z.string()]) }).passthrough();

export function createAutoDnsClient(
  config: AutoDnsConfig,
  fetcher: FetchLike = fetch
): AutoDnsClient {
  const auth = `Basic ${Buffer.from(`${config.user}:${config.password}`).toString('base64')}`;

  async function call(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    { allowNotFound = false } = {}
  ): Promise<unknown[] | null> {
    await spaced();
    let res: Response;
    try {
      res = await fetcher(`${config.url}${path}`, {
        method,
        headers: {
          Authorization: auth,
          'X-Domainrobot-Context': config.context,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Gruenerator-Sites/1.0',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error: unknown) {
      throw new RegistrarUnavailableError(`AutoDNS ${method} ${path}: ${String(error)}`);
    }
    if (allowNotFound && res.status === 404) return null;
    const json: unknown = await res.json().catch(() => null);
    const parsed = envelopeSchema.safeParse(json);
    if (res.status >= 500 || res.status === 429) {
      throw new RegistrarUnavailableError(`AutoDNS ${method} ${path}: HTTP ${res.status}`);
    }
    if (!parsed.success) {
      throw new Error(`AutoDNS ${method} ${path}: unexpected answer (HTTP ${res.status})`);
    }
    if (parsed.data.status.type === 'ERROR') {
      const code = parsed.data.status.code ?? '';
      // E0105: object not found (domain info before the registration exists).
      if (allowNotFound && /^E0105/.test(code)) return null;
      const detail = parsed.data.messages?.map((m) => m.text).join('; ') ?? '';
      throw new Error(
        `AutoDNS ${method} ${path}: ${code} ${parsed.data.status.text ?? ''} ${detail}`
      );
    }
    return parsed.data.data ?? [];
  }

  return {
    async availability(names) {
      const tlds = [...new Set(names.map((name) => name.slice(name.indexOf('.') + 1)))];
      const label = names[0]?.slice(0, names[0].indexOf('.')) ?? '';
      const data = await call('POST', '/domainstudio', {
        searchToken: label,
        currency: 'EUR',
        sources: { initial: { services: ['WHOIS'], tlds, onlyAvailable: false } },
      });
      const free = new Map<string, boolean>(names.map((name) => [name, false]));
      for (const raw of data ?? []) {
        const item = domainStudioItemSchema.safeParse(raw);
        if (!item.success || !free.has(item.data.domain)) continue;
        free.set(item.data.domain, item.data.services?.whois?.data.status === 'FREE');
      }
      return free;
    },

    async createContact(contact) {
      const data = await call('POST', '/contact', contact);
      const created = contactSchema.safeParse(data?.[0]);
      if (!created.success) throw new Error('AutoDNS contact create returned no id');
      return String(created.data.id);
    },

    async createZone(origin, records) {
      await call('POST', '/zone', {
        origin,
        soa: {
          refresh: 43200,
          retry: 7200,
          expire: 1209600,
          ttl: 86400,
          email: `hostmaster@${origin}`,
        },
        nameServers: config.nameServers.map((name) => ({ name })),
        action: 'COMPLETE',
        wwwInclude: false,
        resourceRecords: records,
      });
    },

    async createDomain(name, ownerContactId) {
      await call('POST', '/domain', {
        name,
        ownerc: { id: ownerContactId },
        adminc: { id: ownerContactId },
        techc: { id: config.techContactId },
        zonec: { id: config.techContactId },
        nameServers: config.nameServers.map((ns) => ({ name: ns })),
        confirmOrder: true,
      });
    },

    async domainInfo(name) {
      const info = await readDomain(name);
      if (!info) return null;
      return { active: info.registrarStatus === 'ACTIVE', payable: info.payable ?? null };
    },

    async cancelAtExpiry(name) {
      await call('POST', `/domain/${encodeURIComponent(name)}/cancelation`, {
        domain: name,
        type: 'DELETE',
        execution: 'EXPIRE',
        disconnect: false,
      });
    },

    async createAuthCode(name) {
      // The JSON answer of `_authinfo1` carries no code; the domain object does afterwards.
      await call('POST', `/domain/${encodeURIComponent(name)}/_authinfo1`, {});
      const code = (await readDomain(name))?.authInfo;
      if (!code) throw new Error(`AutoDNS: no AuthInfo for ${name} after creating it`);
      return code;
    },
  };

  async function readDomain(name: string) {
    const data = await call('GET', `/domain/${encodeURIComponent(name)}`, undefined, {
      allowNotFound: true,
    });
    if (!data) return null;
    const info = domainInfoSchema.safeParse(data[0]);
    return info.success ? info.data : null;
  }
}
