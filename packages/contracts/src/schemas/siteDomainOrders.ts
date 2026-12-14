/**
 * Domain kaufen (`site_domain_orders`): der Grünerator registriert eine Domain für eine Website.
 *
 * Bezahlt wird über Mollie, registriert über InterNetX (AutoDNS). Die Person bzw. Gliederung ist
 * Inhaberin der Domain; ihre Anschrift geht nur einmal an AutoDNS und wird bei uns nicht gespeichert.
 * Nach der Registrierung läuft die Domain über denselben Weg wie eine selbst verbundene
 * (`site_domains`), weil wir ihre Zone samt TXT-Nachweis selbst anlegen.
 */
import { z } from 'zod';

/**
 * `awaiting_payment` → `paid` → `registering` → `active` → `ended`; `cancelled` = Zahlung
 * abgebrochen oder abgelaufen, `failed` = nach der Zahlung schiefgegangen (siehe `problem`,
 * erstattet), `ended` = die Domain ist nicht mehr bei uns (ausgelaufen oder umgezogen).
 */
export const siteDomainOrderStatusSchema = z.enum([
  'awaiting_payment',
  'paid',
  'registering',
  'active',
  'failed',
  'cancelled',
  'ended',
]);
export type SiteDomainOrderStatus = z.infer<typeof siteDomainOrderStatusSchema>;

/** Warum eine bezahlte Bestellung scheiterte; in beiden Fällen wird erstattet. */
export const siteDomainOrderProblemSchema = z.enum(['taken', 'registrar_error']);
export type SiteDomainOrderProblem = z.infer<typeof siteDomainOrderProblemSchema>;

/** Endungen, die wir verkaufen, mit Bruttopreis je Jahr in Cent. */
export const SITE_DOMAIN_TLD_PRICES = { de: 1500, at: 3000, eu: 1500 } as const;
export const siteDomainTldSchema = z.enum(['de', 'at', 'eu']);
export type SiteDomainTld = z.infer<typeof siteDomainTldSchema>;

export const siteDomainOfferSchema = z.object({
  /** ASCII (bei Umlauten `xn--…`), so wird registriert. */
  domain: z.string(),
  /** So, wie Menschen sie schreiben (`grüne-anna.de`). */
  display_domain: z.string(),
  tld: siteDomainTldSchema,
  available: z.boolean(),
  price_cents: z.number().int(),
});
export type SiteDomainOffer = z.infer<typeof siteDomainOfferSchema>;

/**
 * Verlängerung um ein Jahr. `due`: fällig, Zahlung bis `pay_until` möglich; `paid`: bezahlt, die
 * Domain verlängert sich zum Ablauf; `lapsed`: nicht rechtzeitig bezahlt, zum Ablauf gekündigt.
 */
export const siteDomainRenewalStatusSchema = z.enum(['due', 'paid', 'lapsed']);
export type SiteDomainRenewalStatus = z.infer<typeof siteDomainRenewalStatusSchema>;

export const siteDomainRenewalSchema = z.object({
  status: siteDomainRenewalStatusSchema,
  price_cents: z.number().int(),
  /** Bis wann bezahlt werden kann, danach wird gekündigt. */
  pay_until: z.string(),
  /** Ende der laufenden Periode. */
  period_end: z.string(),
});
export type SiteDomainRenewal = z.infer<typeof siteDomainRenewalSchema>;

export const siteDomainOrderSchema = z.object({
  id: z.string(),
  domain: z.string(),
  display_domain: z.string(),
  status: siteDomainOrderStatusSchema,
  problem: siteDomainOrderProblemSchema.nullable(),
  price_cents: z.number().int(),
  /** Mollie-Bezahlseite, solange die Zahlung offen ist. */
  checkout_url: z.string().nullable(),
  /** Bezahlt bis (nächste Abrechnung bei der Registry), sobald die Domain registriert ist. */
  expires_at: z.string().nullable(),
  /** Die Verlängerung der laufenden Periode, sobald sie fällig ist. */
  renewal: siteDomainRenewalSchema.nullable(),
  created_at: z.string(),
});
export type SiteDomainOrder = z.infer<typeof siteDomainOrderSchema>;

export const siteDomainPurchaseResponseSchema = z.object({
  /** false: Kauf auf dieser Instanz aus oder (vorerst) nicht freigegeben. */
  enabled: z.boolean(),
  /** Die jüngste Bestellung der Website, auch eine abgeschlossene. */
  order: siteDomainOrderSchema.nullable(),
});
export type SiteDomainPurchaseResponse = z.infer<typeof siteDomainPurchaseResponseSchema>;

export const searchSiteDomainOffersBodySchema = z.object({ name: z.string().min(1).max(253) });
export const siteDomainOffersResponseSchema = z.object({ offers: z.array(siteDomainOfferSchema) });
export type SiteDomainOffersResponse = z.infer<typeof siteDomainOffersResponseSchema>;

/** Inhaber*in der Domain (owner-c bei der Registry). */
export const siteDomainOwnerSchema = z.object({
  type: z.enum(['person', 'organization']),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  organization: z.string().trim().max(200).optional(),
  street: z.string().trim().min(1).max(200),
  postal_code: z.string().trim().min(3).max(12),
  city: z.string().trim().min(1).max(100),
  country: z.enum(['DE', 'AT']),
  email: z.string().trim().email().max(200),
  /** International, z. B. +49 30 1234567. */
  phone: z
    .string()
    .trim()
    .regex(/^\+[0-9][0-9 ./-]{5,25}$/),
});
export type SiteDomainOwner = z.infer<typeof siteDomainOwnerSchema>;

export const orderSiteDomainBodySchema = z.object({
  domain: z.string().min(1).max(253),
  owner: siteDomainOwnerSchema,
});

export const orderSiteDomainResponseSchema = z.object({
  order: siteDomainOrderSchema,
  checkout_url: z.string(),
});
export type OrderSiteDomainResponse = z.infer<typeof orderSiteDomainResponseSchema>;

export const siteDomainCheckoutResponseSchema = z.object({ checkout_url: z.string() });
export type SiteDomainCheckoutResponse = z.infer<typeof siteDomainCheckoutResponseSchema>;

/** Der Code, mit dem ein anderer Anbieter die Domain übernimmt. */
export const siteDomainAuthCodeResponseSchema = z.object({ auth_code: z.string() });
export type SiteDomainAuthCodeResponse = z.infer<typeof siteDomainAuthCodeResponseSchema>;

export const SITE_DOMAIN_ORDER_MESSAGES = {
  disabled: 'Domains kaufen ist auf dieser Instanz nicht eingerichtet',
  invalid: 'Das ist kein Domainname, den wir anbieten (z. B. dein-name.de)',
  own: 'Diese Domain gehört zum Grünerator',
  unavailable: 'Diese Domain ist schon vergeben',
  open_order: 'Für diese Website läuft schon eine Bestellung',
  has_domain: 'Diese Website hat schon eine Domain. Trenne sie zuerst',
  registrar_unavailable:
    'Der Domain-Anbieter antwortet gerade nicht. Versuch es gleich noch einmal',
  payment_unavailable: 'Der Zahlungsdienst antwortet gerade nicht. Versuch es gleich noch einmal',
  no_domain: 'Diese Website hat keine beim Grünerator gekaufte Domain',
  no_renewal_due: 'Gerade ist keine Verlängerung fällig',
  payment_pending:
    'Deine Zahlung ist schon unterwegs. Sobald sie ankommt, ist die Domain verlängert',
} as const;

export const SITE_DOMAIN_ORDER_STATUS_LABEL: Record<SiteDomainOrderStatus, string> = {
  awaiting_payment: 'Wartet auf die Zahlung',
  paid: 'Bezahlt, wird registriert',
  registering: 'Wird registriert',
  active: 'Registriert',
  failed: 'Fehlgeschlagen',
  cancelled: 'Abgebrochen',
  ended: 'Beendet',
};

export const SITE_DOMAIN_ORDER_PROBLEM_MESSAGES: Record<SiteDomainOrderProblem, string> = {
  taken: 'Die Domain wurde vor der Registrierung vergeben. Du bekommst den Betrag zurück.',
  registrar_error: 'Die Registrierung ist fehlgeschlagen. Du bekommst den Betrag zurück.',
};

/**
 * `anna-mueller` + `de` → `anna-mueller.de`; die Endung bestimmt der Kauf, nicht die Eingabe.
 * Umlaute gehen: `grüne-anna` wird zu `xn--grne-anna-…` (Punycode, über `URL` in Browser und Node).
 */
export function splitDomainLabel(input: string): string | null {
  const typed = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(/[./]/, 1)[0];
  if (!typed) return null;
  let label: string;
  try {
    label = new URL(`http://${typed}.de`).hostname.slice(0, -'.de'.length);
  } catch {
    return null;
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return null;
  // `--` an Stelle 3–4 ist den Registries vorbehalten, außer für Punycode.
  if (label.slice(2, 4) === '--' && !label.startsWith('xn--')) return null;
  return label;
}
