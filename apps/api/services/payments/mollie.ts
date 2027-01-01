/**
 * Mollie Payments API v2: create a payment, read it, refund it.
 *
 * A Mollie webhook carries only the payment id and no signature; the state is always read back
 * from the API with our key, so a forged call can at most make us look a payment up early.
 * Docs: https://docs.mollie.com/reference/create-payment
 */
import { z } from 'zod';

import { env } from '../../config/env.js';

const API = 'https://api.mollie.com/v2';

export class PaymentProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentProviderUnavailableError';
  }
}

export const molliePaymentStatusSchema = z.enum([
  'open',
  'pending',
  'authorized',
  'paid',
  'canceled',
  'expired',
  'failed',
]);
export type MolliePaymentStatus = z.infer<typeof molliePaymentStatusSchema>;

const paymentSchema = z
  .object({
    id: z.string(),
    status: molliePaymentStatusSchema,
    _links: z
      .object({ checkout: z.object({ href: z.string() }).optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

export interface MolliePayment {
  id: string;
  status: MolliePaymentStatus;
  checkoutUrl: string | null;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface MollieClient {
  createPayment(input: {
    amountCents: number;
    description: string;
    redirectUrl: string;
    /** Omitted when unreachable from outside (localhost); the background sync covers it then. */
    webhookUrl: string | null;
    metadata: Record<string, string>;
    /**
     * Stable key for this logical payment (e.g. `site-domain-order:<id>`): a retry or a parallel
     * request with the same key gets the same payment back instead of creating a second one.
     */
    idempotencyKey?: string;
  }): Promise<MolliePayment>;
  getPayment(id: string): Promise<MolliePayment>;
  refund(id: string, amountCents: number, description: string): Promise<void>;
}

export function mollieConfigured(): boolean {
  return Boolean(env.MOLLIE_API_KEY);
}

/** `1500` → `"15.00"`: Mollie wants a string with exactly two decimals. */
export function mollieAmount(cents: number): { currency: 'EUR'; value: string } {
  return { currency: 'EUR', value: (cents / 100).toFixed(2) };
}

export function createMollieClient(
  apiKey: string | undefined = env.MOLLIE_API_KEY,
  fetcher: FetchLike = fetch
): MollieClient {
  if (!apiKey) throw new Error('MOLLIE_API_KEY is not set');

  async function call(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>
  ): Promise<unknown> {
    let res: Response;
    try {
      res = await fetcher(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...extraHeaders,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: unknown) {
      throw new PaymentProviderUnavailableError(`Mollie ${method} ${path}: ${String(error)}`);
    }
    if (res.status >= 500 || res.status === 429) {
      throw new PaymentProviderUnavailableError(`Mollie ${method} ${path}: HTTP ${res.status}`);
    }
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = (json as { detail?: unknown } | null)?.detail;
      throw new Error(`Mollie ${method} ${path}: HTTP ${res.status} ${String(detail ?? '')}`);
    }
    return json;
  }

  const toPayment = (json: unknown): MolliePayment => {
    const payment = paymentSchema.parse(json);
    return {
      id: payment.id,
      status: payment.status,
      checkoutUrl: payment._links?.checkout?.href ?? null,
    };
  };

  return {
    async createPayment(input) {
      return toPayment(
        await call(
          'POST',
          '/payments',
          {
            amount: mollieAmount(input.amountCents),
            description: input.description,
            redirectUrl: input.redirectUrl,
            ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
            metadata: input.metadata,
          },
          input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : undefined
        )
      );
    },
    async getPayment(id) {
      return toPayment(await call('GET', `/payments/${encodeURIComponent(id)}`));
    },
    async refund(id, amountCents, description) {
      await call('POST', `/payments/${encodeURIComponent(id)}/refunds`, {
        amount: mollieAmount(amountCents),
        description,
      });
    },
  };
}
