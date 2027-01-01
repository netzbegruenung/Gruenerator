import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/env.js', () => ({ env: {} }));

const { createMollieClient, mollieAmount, PaymentProviderUnavailableError } =
  await import('./mollie.js');

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('mollieAmount', () => {
  it('formats cents with exactly two decimals', () => {
    expect(mollieAmount(1500)).toEqual({ currency: 'EUR', value: '15.00' });
    expect(mollieAmount(2999)).toEqual({ currency: 'EUR', value: '29.99' });
  });
});

describe('Mollie client', () => {
  it('creates a payment and returns the checkout link', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      answer(201, {
        id: 'tr_abc123',
        status: 'open',
        _links: { checkout: { href: 'https://www.mollie.com/checkout/x' } },
      })
    );
    const payment = await createMollieClient('test_key', fetcher).createPayment({
      amountCents: 1500,
      description: 'Domain anna.de',
      redirectUrl: 'https://gruenerator.eu/sites/anna',
      webhookUrl: null,
      metadata: { order_id: 'o1' },
    });
    expect(payment).toEqual({
      id: 'tr_abc123',
      status: 'open',
      checkoutUrl: 'https://www.mollie.com/checkout/x',
    });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.mollie.com/v2/payments');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test_key');
    const body = JSON.parse(String(init.body));
    expect(body.amount).toEqual({ currency: 'EUR', value: '15.00' });
    expect(body).not.toHaveProperty('webhookUrl');
  });

  it('treats 5xx as unavailable', async () => {
    const client = createMollieClient('test_key', vi.fn().mockResolvedValue(answer(502, {})));
    await expect(client.getPayment('tr_x')).rejects.toBeInstanceOf(PaymentProviderUnavailableError);
  });
});
