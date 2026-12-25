import { type SiteDomain, type SiteDomainResponse } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getSiteDomain: vi.fn(),
  setSiteDomain: vi.fn(),
  checkSiteDomain: vi.fn(),
  removeSiteDomain: vi.fn(),
  getSiteDomainPurchase: vi.fn(),
  searchSiteDomainOffers: vi.fn(),
  orderSiteDomain: vi.fn(),
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites: api }) }));
vi.mock('../../../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

import { DomainSettings } from './DomainSettings';

const TARGET = 'grsites.de';
const pending: SiteDomain = {
  hostname: 'www.anna.de',
  alias_hostname: 'anna.de',
  alias_active: false,
  status: 'pending',
  problem: 'txt_missing',
  verify_record_name: '_grsites.www.anna.de',
  verify_record_value: 'grsites-verify=tok',
  verified_at: null,
  last_checked_at: null,
};
const reply = (domain: SiteDomain | null, target: string | null = TARGET) => ({
  status: 200,
  body: { domain, target, target_addresses: ['203.0.113.10'] } satisfies SiteDomainResponse,
});

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DomainSettings siteId="s1" />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe('DomainSettings', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
    api.getSiteDomainPurchase.mockResolvedValue({
      status: 200,
      body: { enabled: false, order: null },
    });
  });

  it('renders nothing when the instance has no own domains', async () => {
    api.getSiteDomain.mockResolvedValue(reply(null, null));
    renderPanel();
    await vi.waitFor(() => expect(api.getSiteDomain).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Eigene Domain' })).toBeNull();
  });

  it('connects a domain and shows the CNAME and TXT records to copy', async () => {
    api.getSiteDomain.mockResolvedValue(reply(null));
    api.setSiteDomain.mockResolvedValue(reply(pending));
    const user = renderPanel();
    await user.type(await screen.findByLabelText('Domain'), 'www.anna.de');
    await user.click(screen.getByRole('button', { name: 'Domain verbinden' }));
    expect(api.setSiteDomain).toHaveBeenCalledWith({
      params: { id: 's1' },
      body: { hostname: 'www.anna.de' },
    });
    expect(await screen.findByText('Wartet auf die DNS-Einträge')).toBeInTheDocument();
    expect(screen.getByText('Der TXT-Eintrag fehlt noch oder stimmt nicht.')).toBeInTheDocument();
    expect(screen.getByText(TARGET)).toBeInTheDocument();
    expect(screen.getByText('grsites-verify=tok')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Wert des TXT-Eintrags kopieren' })
    ).toBeInTheDocument();
  });

  it('a Hauptdomain gets A records with the target addresses instead of a CNAME', async () => {
    api.getSiteDomain.mockResolvedValue(
      reply({ ...pending, hostname: 'anna.de', alias_hostname: 'www.anna.de' })
    );
    renderPanel();
    expect(await screen.findByText('203.0.113.10')).toBeInTheDocument();
    expect(screen.queryByText('CNAME')).toBeNull();
  });

  it('a name under a two-part suffix gets the CNAME plus the A records as the other way', async () => {
    api.getSiteDomain.mockResolvedValue(
      reply({ ...pending, hostname: 'gruene-graz.or.at', alias_hostname: 'www.gruene-graz.or.at' })
    );
    renderPanel();
    expect(await screen.findByText('CNAME')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.10')).toBeInTheDocument();
    expect(screen.getByText(/lässt dein Anbieter dort keinen CNAME zu/)).toBeInTheDocument();
  });

  it('a www name gets only the CNAME', async () => {
    api.getSiteDomain.mockResolvedValue(reply(pending));
    renderPanel();
    expect(await screen.findByText('CNAME')).toBeInTheDocument();
    expect(screen.queryByText('203.0.113.10')).toBeNull();
  });

  it('an active domain links to the site and hides the records', async () => {
    api.getSiteDomain.mockResolvedValue(
      reply({ ...pending, status: 'active', problem: null, alias_active: true })
    );
    renderPanel();
    expect(await screen.findByRole('link', { name: 'www.anna.de' })).toHaveAttribute(
      'href',
      'https://www.anna.de'
    );
    expect(screen.queryByText('grsites-verify=tok')).toBeNull();
    expect(screen.getByText(/anna\.de leitet auf www\.anna\.de weiter/)).toBeInTheDocument();
  });

  it('says the certificate is on its way right after activation, not later', async () => {
    const active = { ...pending, status: 'active' as const, problem: null };
    const setup = /Die Verschlüsselung wird gerade eingerichtet/;
    api.getSiteDomain.mockResolvedValue(
      reply({ ...active, verified_at: new Date().toISOString() })
    );
    renderPanel();
    expect(await screen.findByText(setup)).toBeInTheDocument();
    cleanup();

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    api.getSiteDomain.mockResolvedValue(reply({ ...active, verified_at: yesterday }));
    renderPanel();
    expect(await screen.findByRole('link', { name: 'www.anna.de' })).toBeInTheDocument();
    expect(screen.queryByText(setup)).toBeNull();
  });

  it('disconnecting asks once more', async () => {
    api.getSiteDomain.mockResolvedValue(reply(pending));
    api.removeSiteDomain.mockResolvedValue({ status: 204, body: undefined });
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Domain trennen' }));
    expect(api.removeSiteDomain).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Wirklich trennen' }));
    expect(api.removeSiteDomain).toHaveBeenCalledWith({ params: { id: 's1' } });
    expect(await screen.findByLabelText('Domain')).toBeInTheDocument();
  });
});
