import { MEDIATHEK_QUERY_KEY } from '@gruenerator/shared/media-library';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const sites = vi.hoisted(() => ({
  getSiteByHandle: vi.fn(),
  updateSite: vi.fn(),
  deleteSite: vi.fn(),
  listSites: vi.fn(),
  createSite: vi.fn(),
  renameSite: vi.fn(),
  duplicateSite: vi.fn(),
  publishSite: vi.fn(),
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites }) }));
vi.mock('@gruenerator/collab', () => ({ removeDocCache: vi.fn() }));
vi.mock('../SitesContext', () => ({ useAuth: () => ({ user: { locale: 'de-AT' } }) }));

import {
  CurrentSiteProvider,
  siteHandleKey,
  useSite,
  useSiteByHandle,
  useSiteLocale,
  useSiteMutations,
} from './useSite';

const site = (subdomain: string) => ({ id: 's1', subdomain, site_title: 'Anna' });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sites.getSiteByHandle.mockResolvedValue({
    status: 200,
    body: { site: site('anna'), public_origin: 'https://grsites.de' },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <CurrentSiteProvider
        value={{
          site: site('anna') as never,
          role: 'admin',
          group: null,
          public_origin: 'https://grsites.de',
          locale: 'de-DE',
        }}
      >
        {children}
      </CurrentSiteProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

describe('useSite', () => {
  it('a renamed address lands in the open entry and under the new address', async () => {
    const { client, wrapper } = setup();
    const { result } = renderHook(() => ({ byHandle: useSiteByHandle('anna'), site: useSite() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.byHandle.site?.subdomain).toBe('anna'));

    sites.updateSite.mockResolvedValue({ status: 200, body: { site: site('anna-wien') } });
    await act(() => result.current.site.updateSite({ id: 's1', data: { subdomain: 'anna-wien' } }));

    // The editor still on /sites/anna now sees the new address and moves there.
    await waitFor(() => expect(result.current.byHandle.site?.subdomain).toBe('anna-wien'));
    expect(client.getQueryData(siteHandleKey('anna-wien'))).toMatchObject({
      site: { subdomain: 'anna-wien' },
    });
  });

  it("the open site's locale wins over the person's own", () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useSiteLocale(), { wrapper });
    expect(result.current).toBe('de-DE');
  });

  it('outside an open site the person’s own locale stands in', () => {
    const client = new QueryClient();
    const { result } = renderHook(() => useSiteLocale(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    expect(result.current).toBe('de-AT');
  });

  it('an API without the locale field falls back to the person’s own locale', async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useSiteByHandle('anna'), { wrapper });
    await waitFor(() => expect(result.current.site?.subdomain).toBe('anna'));
    expect(result.current.locale).toBe('de-AT');
  });

  it('a missing site reads as null, not as an error', async () => {
    const { wrapper } = setup();
    sites.getSiteByHandle.mockResolvedValue({ status: 404, body: { error: 'x' } });
    const { result } = renderHook(() => useSiteByHandle('bert'), { wrapper });
    await waitFor(() => expect(result.current.site).toBeNull());
    expect(result.current.error).toBeNull();
  });

  it('useSite outside the editor throws', () => {
    const client = new QueryClient();
    expect(() =>
      renderHook(() => useSite(), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      })
    ).toThrow(/CurrentSiteProvider/);
  });

  it.each([
    ['createSite', {}],
    ['renameSite', { id: 's1', title: 'Neu' }],
    ['duplicateSite', 's1'],
    ['togglePublish', { id: 's1', publish: true }],
    ['deleteSite', 's1'],
  ] as const)('%s refreshes the Workplace list', async (name, args) => {
    const { client, wrapper } = setup();
    const done = { status: 200, body: { site: site('anna') } };
    for (const call of ['createSite', 'renameSite', 'duplicateSite', 'publishSite'] as const) {
      sites[call].mockResolvedValue(done);
    }
    sites.deleteSite.mockResolvedValue({ status: 200, body: {} });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useSiteMutations(), { wrapper });
    const run = result.current[name] as (input: unknown) => Promise<unknown>;
    await act(() => run(args));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MEDIATHEK_QUERY_KEY });
  });
});
