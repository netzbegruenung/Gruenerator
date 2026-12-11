/**
 * DNS check for the own domain of a Website: does the name point at us, and does it carry the token?
 *
 * "Points at us" means every A/AAAA address of the name is one of the addresses of the target
 * (`SITES_CUSTOM_DOMAIN_TARGET`). That covers a CNAME onto the target and a Hauptdomain with A/AAAA
 * records alike, and it rejects a name that answers half of its clients from somewhere else (the
 * certificate challenge would land there). The TXT token keeps a second person from claiming a name
 * that the owner has pointed at us but not entered yet.
 */
import { promises as dns } from 'node:dns';

import {
  SITE_DOMAIN_VERIFY_LABEL,
  SITE_DOMAIN_VERIFY_PREFIX,
  type SiteDomainProblem,
  siteHostnameAlias,
} from '@gruenerator/contracts';

export interface DnsResolver {
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
  resolveTxt(hostname: string): Promise<string[][]>;
}

export type DomainDnsResult =
  { ok: true; aliasActive: boolean } | { ok: false; problem: SiteDomainProblem };

/** A name without records is an answer; a timeout or SERVFAIL is not. */
const NO_RECORDS = new Set(['ENOTFOUND', 'ENODATA', 'ENONAME', 'NXDOMAIN']);

class TransientDnsError extends Error {}

async function lookup<T>(query: () => Promise<T[]>): Promise<T[]> {
  try {
    return await query();
  } catch (error: unknown) {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && NO_RECORDS.has(code)) return [];
    throw new TransientDnsError(String(code ?? error));
  }
}

async function addresses(resolver: DnsResolver, hostname: string) {
  const [v4, v6] = await Promise.all([
    lookup(() => resolver.resolve4(hostname)),
    lookup(() => resolver.resolve6(hostname)),
  ]);
  return { v4, v6 };
}

export function verifyRecordName(hostname: string): string {
  return `${SITE_DOMAIN_VERIFY_LABEL}.${hostname}`;
}

export function verifyRecordValue(token: string): string {
  return `${SITE_DOMAIN_VERIFY_PREFIX}${token}`;
}

export async function checkDomainDns(
  hostname: string,
  token: string,
  target: string,
  resolver: DnsResolver = dns
): Promise<DomainDnsResult> {
  try {
    const ours = await addresses(resolver, target);
    if (ours.v4.length + ours.v6.length === 0) throw new TransientDnsError('target has no address');
    const pointsAtUs = async (name: string) => {
      const { v4, v6 } = await addresses(resolver, name);
      return (
        v4.length + v6.length > 0 &&
        v4.every((a) => ours.v4.includes(a)) &&
        v6.every((a) => ours.v6.includes(a))
      );
    };

    const txt = await lookup(() => resolver.resolveTxt(verifyRecordName(hostname)));
    if (!txt.some((chunks) => chunks.join('') === verifyRecordValue(token))) {
      return { ok: false, problem: 'txt_missing' };
    }
    if (!(await pointsAtUs(hostname))) return { ok: false, problem: 'not_pointing' };
    return { ok: true, aliasActive: await pointsAtUs(siteHostnameAlias(hostname)) };
  } catch (error: unknown) {
    if (error instanceof TransientDnsError) return { ok: false, problem: 'dns_error' };
    throw error;
  }
}
