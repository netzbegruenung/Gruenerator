import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  list: { current: {} as Record<string, unknown> },
  projects: { current: [] as Array<{ isAdmin: boolean }> },
}));

vi.mock('../hooks/useSite', () => ({
  useSiteList: () => hoisted.list.current,
  // The tile menu's unpublish and delete; SiteTile.vitest.tsx covers them.
  useSiteMutations: () => ({ togglePublish: vi.fn(), deleteSite: vi.fn() }),
}));
vi.mock('../hooks/useSiteSharing', () => ({
  useSiteProjects: () => ({ data: hoisted.projects.current }),
}));
vi.mock('../SitesContext', () => ({
  FROM_OVERVIEW_STATE: { fromOverview: true },
  useAuth: () => ({ user: { display_name: 'Anna Beispiel', locale: 'de-DE' } }),
  useSitesPaths: () => ({
    overview: '/sites',
    create: '/sites/erstellen',
    site: (handle: string) => `/sites/${handle}`,
  }),
}));

import { SitesOverviewPage } from './SitesOverviewPage';

function summary(subdomain: string, over: Record<string, unknown> = {}) {
  return {
    id: subdomain,
    subdomain,
    site_title: `Seite ${subdomain}`,
    is_published: false,
    last_published: null,
    moderation: 'ok',
    updated_at: '2026-11-20T10:00:00Z',
    profile_image: null,
    theme: null,
    preview: null,
    role: 'admin',
    group: null,
    is_creator: true,
    ...over,
  };
}

function setList(sites: unknown[] | null, limit = 25) {
  hoisted.list.current = {
    sites,
    publicOrigin: 'https://grsites.de',
    limit,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  };
}

function Where() {
  const location = useLocation();
  const state = location.state as { fromOverview?: boolean } | null;
  return (
    <span data-testid="pfad" data-from-overview={String(state?.fromOverview === true)}>
      {location.pathname}
    </span>
  );
}

function renderOverview() {
  return render(
    <MemoryRouter initialEntries={['/sites']}>
      <Routes>
        <Route path="/sites" element={<SitesOverviewPage />} />
        <Route path="/sites/:handle" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SitesOverviewPage', () => {
  beforeEach(() => {
    setList([]);
    hoisted.projects.current = [];
  });

  it('lists every site with its address and status, linking to its editor', async () => {
    setList([
      summary('anna'),
      summary('anna-wien', { is_published: true }),
      summary('anna-alt', { moderation: 'hidden' }),
    ]);
    renderOverview();
    expect(screen.getByText('3 von 25')).toBeInTheDocument();
    expect(screen.getByText('grsites.de/anna-wien')).toBeInTheDocument();
    expect(screen.getByText('Entwurf')).toBeInTheDocument();
    expect(screen.getByText('Veröffentlicht')).toBeInTheDocument();
    expect(screen.getByText('Ausgeblendet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Seite anna-wien bearbeiten' }));
    const where = screen.getByTestId('pfad');
    expect(where).toHaveTextContent('/sites/anna-wien');
    expect(where).toHaveAttribute('data-from-overview', 'true');
  });

  it('pins the actions menu of a published site onto its thumbnail', () => {
    setList([summary('anna-wien', { is_published: true })]);
    renderOverview();
    const wrapper = screen.getByRole('button', { name: 'Aktionen' }).closest('div');
    expect(wrapper).toHaveClass('absolute', 'z-[2]');
    expect(wrapper).not.toHaveClass('relative');
  });

  it('draws the site in miniature: initials without a portrait, drafts in full colour', () => {
    setList([summary('anna'), summary('anna-wien', { is_published: true })]);
    const { container } = renderOverview();
    const thumbs = container.querySelectorAll('[aria-hidden="true"].aspect-\\[16\\/9\\]');
    expect(thumbs).toHaveLength(2);
    const [draft, live] = Array.from(thumbs);
    expect(draft).toHaveTextContent('SA');
    expect(draft).not.toHaveClass('saturate-[.35]');
    expect(live).not.toHaveClass('saturate-[.35]');
    // Without a preview_url (older server, no Sites host) the miniature is all there is.
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('lays the real page from preview_url over the miniature, out of reach of focus', () => {
    const url = 'https://grsites.de/_site/vorschau/tok.sig';
    setList([summary('anna', { preview_url: url })]);
    const { container } = renderOverview();
    const frame = container.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame).toHaveAttribute('src', url);
    expect(frame).toHaveAttribute('tabindex', '-1');
    expect(frame).toHaveAttribute('loading', 'lazy');
    expect(frame?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('draws the published hero: the claim on the photo, else name and tagline', () => {
    setList([
      summary('foto', {
        profile_image: '/portrait.jpg',
        preview: {
          tagline: 'Für Kiel',
          claim: 'Mehr Grün für alle',
          blocks: [
            { id: 'h', type: 'hero', layout: 'vollbild' },
            { id: 'c', type: 'contact', backgroundImageUrl: '/kontakt.jpg' },
          ],
        },
      }),
      summary('portrait', {
        preview: {
          tagline: 'Für Kiel',
          claim: 'Mehr Grün für alle',
          blocks: [{ id: 'h', type: 'hero', layout: 'portrait' }],
        },
      }),
    ]);
    const { container } = renderOverview();
    const [photo, plain] = Array.from(
      container.querySelectorAll('[aria-hidden="true"].aspect-\\[16\\/9\\]')
    );
    expect(photo).toHaveTextContent('Mehr Grün für alle');
    expect(photo).not.toHaveTextContent('Für Kiel');
    expect(
      Array.from(photo!.querySelectorAll('img')).map((img) => img.getAttribute('src'))
    ).toEqual(['/portrait.jpg', '/kontakt.jpg']);
    expect(plain).not.toHaveTextContent('Mehr Grün für alle');
    expect(plain).toHaveTextContent('Für Kiel');
    expect(plain).toHaveTextContent('SP');
  });

  it('opens the create flow from the button', async () => {
    setList([summary('anna')]);
    renderOverview();
    await userEvent.click(screen.getByRole('button', { name: 'Neue Website' }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites/erstellen');
  });

  it('goes straight to creating when there is no site yet', () => {
    setList([]);
    renderOverview();
    const where = screen.getByTestId('pfad');
    expect(where).toHaveTextContent('/sites/erstellen');
    expect(where).toHaveAttribute('data-from-overview', 'false');
  });

  it('disables a new site at the limit', () => {
    setList([summary('a1'), summary('a2')], 2);
    renderOverview();
    expect(screen.getByRole('button', { name: 'Neue Website' })).toBeDisabled();
    expect(screen.getByText(/Höchstzahl an Websites/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Neue Website erstellen' })).toBeNull();
  });

  it('greets by first name', () => {
    setList([summary('anna')]);
    renderOverview();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Deine Websites, Anna');
  });

  it('finds a site by address and opens it from the search', async () => {
    setList([summary('anna'), summary('kreistag-berta', { site_title: 'Berta für den Kreistag' })]);
    renderOverview();
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Websites durchsuchen' }), 'kreistag');
    expect(screen.queryByRole('button', { name: /Seite anna/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Berta für den Kreistag/ }));
    const where = screen.getByTestId('pfad');
    expect(where).toHaveTextContent('/sites/kreistag-berta');
    expect(where).toHaveAttribute('data-from-overview', 'true');
  });

  it('offers creating from the search, also without a match', async () => {
    setList([summary('anna')]);
    renderOverview();
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Websites durchsuchen' }), 'zzz');
    expect(screen.getByText('Keine Website gefunden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Neue Website erstellen.*Beschreibung/ }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites/erstellen');
  });

  it('sorts sites into own, project and shared sections', () => {
    setList([
      summary('eigene'),
      summary('kv', {
        group: { id: 'g1', name: 'Kreisverband' },
        role: 'editor',
        is_creator: false,
      }),
      summary('fremde', { role: 'viewer', is_creator: false }),
      summary('coadmin', { role: 'admin', is_creator: false }),
      summary('degradiert', { role: 'editor', is_creator: true }),
    ]);
    renderOverview();
    const own = screen.getByRole('region', { name: 'Meine Websites' });
    const projects = screen.getByRole('region', { name: 'Projekte' });
    const shared = screen.getByRole('region', { name: 'Mit mir geteilt' });
    expect(within(own).getByRole('link', { name: 'Seite eigene bearbeiten' })).toBeInTheDocument();
    expect(within(projects).getByRole('link', { name: 'Seite kv bearbeiten' })).toBeInTheDocument();
    expect(within(projects).getByText('Projekt: Kreisverband')).toBeInTheDocument();
    expect(
      within(shared).getByRole('link', { name: 'Seite fremde bearbeiten' })
    ).toBeInTheDocument();
    // A co-admin did not create the site; a demoted creator still did.
    expect(
      within(shared).getByRole('link', { name: 'Seite coadmin bearbeiten' })
    ).toBeInTheDocument();
    expect(
      within(own).getByRole('link', { name: 'Seite degradiert bearbeiten' })
    ).toBeInTheDocument();
  });

  it('keeps a new site open at the limit for a project admin', () => {
    hoisted.projects.current = [{ isAdmin: true }];
    setList([summary('a1'), summary('a2')], 2);
    renderOverview();
    expect(screen.getByRole('button', { name: 'Neue Website' })).toBeEnabled();
  });

  it('does not count co-admin sites against the personal limit', () => {
    setList([summary('a1'), summary('b1', { is_creator: false })], 2);
    renderOverview();
    expect(screen.getByRole('button', { name: 'Neue Website' })).toBeEnabled();
  });
});
