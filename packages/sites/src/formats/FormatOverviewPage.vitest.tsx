import { type CreateSiteBody } from '@gruenerator/contracts';
import { Announcer } from '@gruenerator/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { SitesApiError } from '../utils/errorHandler';

const SOURCE = '3f0a2c1e-5b7d-4e8f-9a1b-2c3d4e5f6a7b';

const m = vi.hoisted(() => ({
  createSite: vi.fn(),
  toastError: vi.fn(),
  sites: [] as Array<Record<string, unknown>> | null,
  locale: 'de-DE' as 'de-DE' | 'de-AT',
}));

vi.mock('../SitesContext', () => ({
  useAuth: () => ({
    user: { display_name: 'Anna Muster', email: 'a@b.de', locale: m.locale },
  }),
  useSitesPaths: () => ({ site: (handle: string) => `/sites/${handle}` }),
}));
vi.mock('../hooks/useSite', () => ({
  useSiteList: () => ({ sites: m.sites, isLoading: m.sites === null }),
  useCreateSite: () => ({ createSite: m.createSite }),
}));
vi.mock('../hooks/useToast', () => ({ useToast: () => ({ error: m.toastError }) }));
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({
    sites: {
      checkSubdomain: () => Promise.resolve({ status: 200, body: { available: true } }),
    },
  }),
}));
vi.mock('../preview/ScaledSitePreview', () => ({
  ScaledSitePreview: ({ snapshot }: { snapshot: { site_title: string } }) => (
    <div data-testid="vorschau">{snapshot.site_title}</div>
  ),
}));

let report: (() => void)[] = [];
beforeEach(() => {
  report = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        report.push(() => this.callback([{ isIntersecting: true }]));
      }
      disconnect() {}
    }
  );
  m.createSite.mockReset().mockResolvedValue({ subdomain: 'anna-muster' });
  m.toastError.mockReset();
  m.sites = [];
  m.locale = 'de-DE';
});

import { FormatOverviewPage } from './FormatOverviewPage';

function Where() {
  return <span data-testid="pfad">{useLocation().pathname}</span>;
}

const open = (search = '') =>
  render(
    <MemoryRouter initialEntries={[`/sites/erstellen/formate${search}`]}>
      <Routes>
        <Route path="/sites/erstellen/formate" element={<FormatOverviewPage />} />
        <Route path="/sites/:handle" element={<Where />} />
      </Routes>
      <Announcer />
    </MemoryRouter>
  );

const LINKS = ['Klar verwenden', 'Plakat-Linktree verwenden', 'Kacheln verwenden'];
const CARDS = ['Karte verwenden', 'Bild verwenden', 'Plakat-Visitenkarte verwenden'];
const buttons = () =>
  screen.getAllByRole('button', { name: /verwenden$/ }).map((b) => b.getAttribute('aria-label'));

async function use(name: string): Promise<CreateSiteBody> {
  await userEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(m.createSite).toHaveBeenCalled());
  return m.createSite.mock.calls[0]![0] as CreateSiteBody;
}

describe('FormatOverviewPage', () => {
  it('offers the six designs, each with a name of its own', () => {
    open();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Linktrees und Visitenkarten' })
    ).toBeInTheDocument();
    expect(buttons()).toEqual([...LINKS, ...CARDS]);
  });

  it('filters by the tabs and by the address', async () => {
    const { unmount } = open();
    await userEvent.click(screen.getByRole('tab', { name: 'Visitenkarten' }));
    expect(buttons()).toEqual(CARDS);
    await userEvent.click(screen.getByRole('tab', { name: 'Linktrees' }));
    expect(buttons()).toEqual(LINKS);
    unmount();

    open('?art=karten');
    expect(buttons()).toEqual(CARDS);
  });

  it('draws a preview only once it comes into view', () => {
    open();
    expect(screen.queryAllByTestId('vorschau')).toHaveLength(0);
    expect(report).toHaveLength(24);
    act(() => report[0]!());
    expect(screen.getAllByTestId('vorschau')).toHaveLength(1);
    act(() => report.forEach((seen) => seen()));
    expect(screen.getAllByTestId('vorschau')).toHaveLength(24);
  });

  it('names the colours as the country has them', () => {
    m.locale = 'de-AT';
    open('?art=links');
    expect(screen.getByText('Feste Links, Hellgrün')).toBeInTheDocument();
    expect(screen.queryByText(/Eukalyptus/)).toBeNull();
  });

  it('creates the page from the profile and opens it', async () => {
    open();
    const body = await use('Klar verwenden');
    expect(body).toMatchObject({
      subdomain: 'anna-muster',
      site_title: 'Anna Muster',
      contact_email: 'a@b.de',
      theme: 'hell',
      sections: { format: { kind: 'links', design: 'klar' } },
    });
    expect(body.sections?.pages?.[0]?.blocks.map((b) => b.type)).toEqual([
      'hero',
      'actions',
      'themes',
    ]);
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna-muster');
  });

  it('starts the poster in its own colour and a card without an address', async () => {
    const { unmount } = open();
    expect((await use('Plakat-Linktree verwenden')).theme).toBe('leuchtend');
    unmount();
    m.createSite.mockClear();
    open();
    expect((await use('Karte verwenden')).sections?.format).toEqual({
      kind: 'card',
      design: 'karte',
    });
  });

  it.each([
    ['the only site with articles', [SOURCE], SOURCE],
    ['no site with articles', [], undefined],
    ['two of them', [SOURCE, 'x'], undefined],
  ])('takes the articles of %s', async (_name, ids, expected) => {
    m.sites = ids.map((id) => ({
      id,
      subdomain: `s-${id}`,
      has_posts: true,
      is_published: true,
      role: 'editor',
    }));
    open();
    const { sections } = await use('Klar verwenden');
    expect(sections?.format).toEqual({
      kind: 'links',
      design: 'klar',
      ...(expected ? { postsFrom: expected } : {}),
    });
  });

  it('waits for the own sites, whose addresses and articles it needs', () => {
    m.sites = null;
    open();
    expect(screen.getByRole('button', { name: 'Klar verwenden' })).toBeDisabled();
  });

  it('creates once on a double click', async () => {
    m.createSite.mockReturnValue(new Promise(() => {}));
    open();
    await userEvent.dblClick(screen.getByRole('button', { name: 'Klar verwenden' }));
    await waitFor(() => expect(m.createSite).toHaveBeenCalled());
    expect(m.createSite).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Seite wird angelegt')).toHaveAttribute('aria-live', 'polite');
  });

  it('shows why the server refused, and lets the person try again', async () => {
    m.createSite.mockRejectedValue(new SitesApiError(409, 'Du hast schon 25 Websites.'));
    open();
    await use('Klar verwenden');
    await waitFor(() =>
      expect(JSON.stringify(m.toastError.mock.calls)).toContain('Du hast schon 25 Websites.')
    );
    expect(screen.getByRole('button', { name: 'Klar verwenden' })).toBeEnabled();
  });

  it('has no axe violations', async () => {
    const { container } = open();
    act(() => report.forEach((seen) => seen()));
    expect(
      await axe(within(container).getByRole('heading', { level: 1 }).closest('div')!.parentElement!)
    ).toHaveNoViolations();
  });
});
