import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getSiteDomainPurchase: vi.fn(),
  searchSiteDomainOffers: vi.fn(),
  orderSiteDomain: vi.fn(),
  renewSiteDomain: vi.fn(),
  getSiteDomainAuthCode: vi.fn(),
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites: api }) }));
vi.mock('../../../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

import { DomainPurchase } from './DomainPurchase';

const assign = vi.fn();

function renderPurchase(hasDomain = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DomainPurchase siteId="s1" hasDomain={hasDomain} onCheckout={assign} />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

const order = {
  id: 'o1',
  domain: 'anna.de',
  display_domain: 'anna.de',
  status: 'awaiting_payment' as const,
  problem: null,
  price_cents: 1500,
  checkout_url: 'https://www.mollie.com/checkout/x',
  expires_at: null,
  renewal: null,
  created_at: '2026-12-14T10:00:00Z',
};

describe('DomainPurchase', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
    assign.mockReset();
  });
  afterEach(cleanup);

  it('renders nothing when buying is off', async () => {
    api.getSiteDomainPurchase.mockResolvedValue({
      status: 200,
      body: { enabled: false, order: null },
    });
    renderPurchase();
    await vi.waitFor(() => expect(api.getSiteDomainPurchase).toHaveBeenCalled());
    expect(screen.queryByLabelText('Domain kaufen')).toBeNull();
  });

  it('searches, picks a free name, takes the owner and sends the person to Mollie', async () => {
    api.getSiteDomainPurchase.mockResolvedValue({
      status: 200,
      body: { enabled: true, order: null },
    });
    api.searchSiteDomainOffers.mockResolvedValue({
      status: 200,
      body: {
        offers: [
          {
            domain: 'anna.de',
            display_domain: 'anna.de',
            tld: 'de',
            available: true,
            price_cents: 1500,
          },
          {
            domain: 'anna.eu',
            display_domain: 'anna.eu',
            tld: 'eu',
            available: false,
            price_cents: 1500,
          },
        ],
      },
    });
    api.orderSiteDomain.mockResolvedValue({
      status: 200,
      body: { order, checkout_url: order.checkout_url },
    });
    const user = renderPurchase();

    await user.type(await screen.findByLabelText('Domain kaufen'), 'anna');
    await user.click(screen.getByRole('button', { name: 'Verfügbarkeit prüfen' }));
    expect(await screen.findByText(/vergeben/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'anna.eu auswählen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'anna.de auswählen' }));

    await user.type(screen.getByLabelText('Vorname (Ansprechperson)'), 'Anna');
    await user.type(screen.getByLabelText('Nachname'), 'Müller');
    await user.type(screen.getByLabelText('Straße und Hausnummer'), 'Hauptstr. 1');
    await user.type(screen.getByLabelText('PLZ'), '10115');
    await user.type(screen.getByLabelText('Ort'), 'Berlin');
    await user.type(screen.getByLabelText('E-Mail'), 'anna@example.org');
    await user.type(screen.getByLabelText(/Telefon/), '+49 30 1234567');
    await user.click(screen.getByRole('button', { name: 'Weiter zur Zahlung' }));

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(order.checkout_url));
    const [call] = api.orderSiteDomain.mock.calls[0] as [
      { body: { domain: string; owner: Record<string, unknown> } },
    ];
    const { body } = call;
    expect(body.domain).toBe('anna.de');
    expect(body.owner).toMatchObject({ type: 'person', last_name: 'Müller', country: 'DE' });
    expect(body.owner).not.toHaveProperty('organization');
  });

  it('shows a running order instead of the search', async () => {
    api.getSiteDomainPurchase.mockResolvedValue({ status: 200, body: { enabled: true, order } });
    renderPurchase();
    expect(await screen.findByText('Wartet auf die Zahlung')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zur Zahlung' })).toHaveAttribute(
      'href',
      order.checkout_url
    );
    expect(screen.queryByLabelText('Domain kaufen')).toBeNull();
  });

  it('after a failed order says so and offers the search again', async () => {
    api.getSiteDomainPurchase.mockResolvedValue({
      status: 200,
      body: {
        enabled: true,
        order: { ...order, status: 'failed', problem: 'taken', checkout_url: null },
      },
    });
    renderPurchase();
    expect(await screen.findByText('Fehlgeschlagen')).toBeInTheDocument();
    expect(screen.getByText(/Betrag zurück/)).toBeInTheDocument();
    expect(screen.getByLabelText('Domain kaufen')).toBeInTheDocument();
  });

  it('shows a bought domain with its renewal, pays it and hands out the transfer code', async () => {
    const payUntil = new Date(Date.now() + 10 * 86_400_000).toISOString();
    api.getSiteDomainPurchase.mockResolvedValue({
      status: 200,
      body: {
        enabled: false,
        order: {
          ...order,
          domain: 'xn--grne-anna-beb.de',
          display_domain: 'grüne-anna.de',
          status: 'active',
          checkout_url: null,
          expires_at: '2027-12-14T10:00:00Z',
          renewal: {
            status: 'due',
            price_cents: 1500,
            pay_until: payUntil,
            period_end: '2027-12-14T10:00:00Z',
          },
        },
      },
    });
    api.renewSiteDomain.mockResolvedValue({
      status: 200,
      body: { checkout_url: 'https://www.mollie.com/checkout/renew' },
    });
    api.getSiteDomainAuthCode.mockResolvedValue({ status: 200, body: { auth_code: 'Xy7' } });
    const user = renderPurchase(true);

    expect(await screen.findByText('grüne-anna.de')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Jetzt verlängern' }));
    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://www.mollie.com/checkout/renew')
    );
    await user.click(screen.getByRole('button', { name: 'Domain mitnehmen' }));
    expect(await screen.findByText('Xy7')).toBeInTheDocument();
  });
});
