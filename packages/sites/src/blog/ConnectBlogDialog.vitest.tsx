import { type PermissionListEntry, type SiteRole } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  sites: { listSites: vi.fn() },
  docs: { listPermissions: vi.fn(), getShareSettings: vi.fn() },
  siteBlog: { createSitePost: vi.fn() },
}));
vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => api }));

import { ConnectBlogDialog } from './ConnectBlogDialog';

const site = (id: string, title: string, role: SiteRole) => ({
  id,
  subdomain: id,
  site_title: title,
  role,
});

const listSites = (...sites: ReturnType<typeof site>[]) =>
  api.sites.listSites.mockResolvedValue({ status: 200, body: { sites } });

const person = (id: string, name: string, level: 'owner' | 'editor' | 'viewer') => ({
  type: 'user' as const,
  user_id: id,
  display_name: name,
  email: null,
  avatar_url: null,
  avatar_robot_id: null,
  permission_level: level,
  granted_at: '2026-12-01T10:00:00.000Z',
});

const shares = (entries: PermissionListEntry[], share_mode = 'private') => {
  api.docs.listPermissions.mockResolvedValue({ status: 200, body: entries });
  api.docs.getShareSettings.mockResolvedValue({
    status: 200,
    body: { share_mode, share_permission: 'editor', is_public: share_mode === 'public' },
  });
};

function renderDialog(over: Partial<Parameters<typeof ConnectBlogDialog>[0]> = {}) {
  const props = {
    documentId: 'd1',
    ownsDocument: true,
    userId: 'me',
    onDuplicate: vi.fn(),
    onConnected: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ConnectBlogDialog {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...props, invalidate };
}

const warning = (name: string) =>
  `Alle, die auf ${name} schreiben dürfen, können dieses Dokument dann bearbeiten. ` +
  'Sie sehen auch Kommentare, frühere Versionen und den Chat zum Dokument. ' +
  'Willst du das nicht, dupliziere das Dokument vorher.';
const warningShown = (name: string) =>
  screen.queryByText((_, node) => node?.tagName === 'P' && node.textContent === warning(name));
const connectButton = () => screen.getByRole('button', { name: 'Als Blogartikel verwenden' });

beforeEach(() => {
  vi.resetAllMocks();
  listSites(site('anna', 'Anna Grün', 'editor'));
  shares([person('me', 'Ich', 'owner')]);
});

describe('ConnectBlogDialog', () => {
  it('zeigt den Warntext aus Abschnitt 5 wörtlich, mit dem Namen der gewählten Website', async () => {
    listSites(site('anna', 'Anna Grün', 'editor'), site('ov', 'OV Nord', 'admin'));
    renderDialog();
    const user = userEvent.setup();
    const anna = await screen.findByRole('radio', { name: /Anna Grün/ });
    // Many Websites scroll in place, so the warning and the button stay in sight.
    expect(anna.closest('.overflow-y-auto')).toHaveClass('max-h-40');
    // Several Websites: none is chosen silently, nothing can be connected.
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    expect(connectButton()).toBeDisabled();

    await user.click(anna);
    expect(warningShown('Anna Grün')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /OV Nord/ }));
    expect(warningShown('OV Nord')).toBeInTheDocument();
    expect(warningShown('Anna Grün')).toBeNull();
    await waitFor(() => expect(connectButton()).toBeEnabled());
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('zählt bestehende Freigaben auf: Personen, Projekte, Link', async () => {
    shares(
      [
        person('me', 'Ich', 'owner'),
        person('u2', 'Ben', 'editor'),
        {
          type: 'group',
          group_id: 'g1',
          group_name: 'OV Nord',
          permission_level: 'viewer',
          shared_at: '2026-12-01T10:00:00.000Z',
          member_count: 4,
        },
      ],
      'public'
    );
    renderDialog();
    const list = await screen.findByRole('list', { name: 'Bisherige Freigaben bleiben bestehen' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    ).toEqual([
      'Person: Ben (darf bearbeiten)',
      'Projekt: OV Nord (darf lesen)',
      'Link: Alle mit dem Link dürfen bearbeiten',
    ]);
  });

  it('lässt nicht verbinden, solange die Freigaben unbekannt sind', async () => {
    api.docs.listPermissions.mockResolvedValue({ status: 500, body: { error: 'x' } });
    renderDialog();
    expect(await screen.findByRole('button', { name: 'Noch einmal versuchen' })).toBeVisible();
    expect(connectButton()).toBeDisabled();
  });

  it('nur Websites mit Schreibrecht stehen zur Wahl; ohne Website führt er zum Anlegen', async () => {
    listSites(site('anna', 'Anna Grün', 'viewer'));
    renderDialog();
    expect(await screen.findByRole('link', { name: 'Website anlegen' })).toHaveAttribute(
      'href',
      '/sites/erstellen'
    );
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Als Blogartikel verwenden' })).toBeNull();
  });

  it('wer das Doc nicht besitzt, bekommt „Duplizieren“ statt des Dialogs', async () => {
    const props = renderDialog({ ownsDocument: false });
    await userEvent.click(await screen.findByRole('button', { name: 'Duplizieren' }));
    expect(props.onDuplicate).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Als Blogartikel verwenden' })).toBeNull();
    expect(api.sites.listSites).not.toHaveBeenCalled();
    expect(api.docs.listPermissions).not.toHaveBeenCalled();
  });

  it('verbindet das Dokument mit der Website und meldet es', async () => {
    api.siteBlog.createSitePost.mockResolvedValue({ status: 201, body: { post: { id: 'p1' } } });
    const props = renderDialog();
    await waitFor(() => expect(connectButton()).toBeEnabled());
    await userEvent.click(connectButton());
    await waitFor(() => expect(props.onConnected).toHaveBeenCalledOnce());
    expect(api.siteBlog.createSitePost).toHaveBeenCalledExactlyOnceWith({
      params: { id: 'anna' },
      body: { documentId: 'd1' },
    });
  });

  it('zeigt den Satz des Servers, wenn er ablehnt', async () => {
    const error = 'Dieses Dokument ist schon ein Artikel.';
    api.siteBlog.createSitePost.mockResolvedValue({ status: 409, body: { error } });
    const props = renderDialog();
    await waitFor(() => expect(connectButton()).toBeEnabled());
    await userEvent.click(connectButton());
    expect(await screen.findByText(error)).toBeInTheDocument();
    expect(props.onConnected).not.toHaveBeenCalled();
    // Somebody else connected it meanwhile: menu and panel read it anew.
    expect(props.invalidate).toHaveBeenCalledWith({
      queryKey: ['sites', 'post-of-document', 'd1'],
    });
  });
});
