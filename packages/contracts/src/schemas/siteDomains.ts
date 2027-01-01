/**
 * Eigene Domain einer Website (`site_domains`): eine je Website, nachgewiesen per DNS.
 *
 * Die Person trägt den Namen ein, unter dem die Website erscheinen soll (`www.anna-mueller.de`).
 * Er muss auf `target` zeigen (CNAME, bei einer Hauptdomain A/AAAA auf dieselben Adressen) und
 * einen TXT-Eintrag mit dem Token tragen. Die Variante mit bzw. ohne `www.` leitet um, sobald auch
 * sie auf uns zeigt (`alias_active`).
 */
import { z } from 'zod';

export const siteDomainStatusSchema = z.enum(['pending', 'active', 'failed']);
export type SiteDomainStatus = z.infer<typeof siteDomainStatusSchema>;

/**
 * Why the last check did not pass. `dns_error` is transient and never deactivates a domain.
 * `in_use`: the records are right, but the name is active on another Website.
 */
export const siteDomainProblemSchema = z.enum([
  'txt_missing',
  'not_pointing',
  'dns_error',
  'in_use',
]);
export type SiteDomainProblem = z.infer<typeof siteDomainProblemSchema>;

/** The domain's state in a word, as the editor and the app show it. */
export const SITE_DOMAIN_STATUS_LABEL: Record<SiteDomainStatus, string> = {
  pending: 'Wartet auf die DNS-Einträge',
  active: 'Verbunden',
  failed: 'Nicht mehr verbunden: die DNS-Einträge passen nicht mehr',
};

/** Why the last check did not pass, in a sentence. */
export const SITE_DOMAIN_PROBLEM_MESSAGES: Record<SiteDomainProblem, string> = {
  txt_missing: 'Der TXT-Eintrag fehlt noch oder stimmt nicht.',
  not_pointing: 'Die Domain zeigt noch nicht (nur) auf uns.',
  dns_error: 'Das DNS hat gerade nicht geantwortet. Wir versuchen es gleich noch einmal.',
  in_use:
    'Diese Domain ist noch mit einer anderen Website verbunden. Trenne sie dort, dann prüfen wir hier noch einmal.',
};

export const SITE_DOMAIN_VERIFY_LABEL = '_grsites';
export const SITE_DOMAIN_VERIFY_PREFIX = 'grsites-verify=';

export const siteDomainSchema = z.object({
  hostname: z.string(),
  alias_hostname: z.string(),
  alias_active: z.boolean(),
  status: siteDomainStatusSchema,
  problem: siteDomainProblemSchema.nullable(),
  verify_record_name: z.string(),
  verify_record_value: z.string(),
  verified_at: z.string().nullable(),
  last_checked_at: z.string().nullable(),
});
export type SiteDomain = z.infer<typeof siteDomainSchema>;

export const siteDomainResponseSchema = z.object({
  domain: siteDomainSchema.nullable(),
  /** The name a domain points at (`domains.grsites.de`); null = eigene Domains sind aus. */
  target: z.string().nullable(),
  /** A/AAAA of `target`, for a Hauptdomain that cannot take a CNAME. Empty if unknown. */
  target_addresses: z.array(z.string()),
});
export type SiteDomainResponse = z.infer<typeof siteDomainResponseSchema>;

export const setSiteDomainBodySchema = z.object({ hostname: z.string().min(1).max(300) });

export const SITE_DOMAIN_MESSAGES = {
  invalid: 'Das ist keine gültige Domain, z. B. www.dein-name.de',
  own: 'Diese Domain gehört zum Grünerator',
  taken: 'Diese Domain ist schon mit einer anderen Website verbunden',
  disabled: 'Eigene Domains sind auf dieser Instanz nicht eingerichtet',
} as const;

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/**
 * `https://WWW.Anna-Müller.de/impressum` → `www.xn--anna-mller-feb.de`. Accepts what people paste
 * (scheme, path, port, trailing dot) and rejects IPs, single labels and anything over 253 chars.
 */
export function normalizeSiteHostname(
  input: string
): { ok: true; hostname: string } | { ok: false } {
  const raw = input.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const authority = raw.split(/[/?#]/, 1)[0] ?? '';
  if (!authority || authority.includes('@')) return { ok: false };
  let hostname: string;
  try {
    hostname = new URL(`http://${authority}`).hostname.replace(/\.$/, '');
  } catch {
    return { ok: false };
  }
  if (hostname.length > 253) return { ok: false };
  const labels = hostname.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return { ok: false };
  if (!TLD.test(labels[labels.length - 1] ?? '')) return { ok: false };
  return { ok: true, hostname };
}

/** `www.anna.de` ↔ `anna.de`; the other spelling redirects to the one the person entered. */
export function siteHostnameAlias(hostname: string): string {
  return hostname.startsWith('www.') ? hostname.slice(4) : `www.${hostname}`;
}
