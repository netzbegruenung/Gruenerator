import { type SiteListItem } from '@gruenerator/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  togglePublish: vi.fn(),
  deleteSite: vi.fn(),
  renameSite: vi.fn(),
  duplicateSite: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../hooks/useSite', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSiteMutations: () => ({
    togglePublish: hoisted.togglePublish,
    deleteSite: hoisted.deleteSite,
    renameSite: hoisted.renameSite,
    duplicateSite: hoisted.duplicateSite,
  }),
}));
vi.mock('../hooks/useToast', () => ({ useToast: () => hoisted.toast }));
// The share dialog loads members and projects; its own test covers it.
vi.mock('../editor/share/SiteShareDialog', () => ({
  SiteShareDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Website teilen" /> : null,
}));

import { SiteTile } from './SiteTile';

function site(over: Partial<SiteListItem> = {}): SiteListItem {
  return {
    id: 's1',
    subdomain: 'anna',
    site_title: 'Anna Beispiel',
    is_published: false,
    last_published: null,
    moderation: 'ok',
    updated_at: null,
    profile_image: null,
    theme: null,
    role: 'admin',
    group: null,
    is_creator: true,
    ...over,
  } as SiteListItem;
}

function renderTile(item: SiteListItem) {
  return render(
    <MemoryRouter>
      <SiteTile site={item} href="/sites/anna" publicOrigin="https://grsites.de" locale="de-DE" />
    </MemoryRouter>
  );
}

async function openMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Aktionen' }));
  return { user, menu: await screen.findByRole('menu') };
}

const labels = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole('menuitem')
    .map((item) => item.textContent);

describe('SiteTile card', () => {
  const coverOf = (container: HTMLElement) =>
    container.querySelector('[aria-hidden="true"].aspect-\\[16\\/9\\]');

  it.each([
    [{ is_published: false }, 'Entwurf'],
    [{ is_published: true }, 'Veröffentlicht'],
    [{ is_published: true, moderation: 'hidden' as const }, 'Ausgeblendet'],
  ])('names the address and the status: %o', (over, status) => {
    renderTile(site(over));
    expect(screen.getByText('grsites.de/anna')).toBeInTheDocument();
    expect(screen.getByText(status)).toBeInTheDocument();
  });

  it('pins the actions menu onto its thumbnail', () => {
    renderTile(site({ is_published: true }));
    const wrapper = screen.getByRole('button', { name: 'Aktionen' }).closest('div');
    expect(wrapper).toHaveClass('absolute', 'z-[2]');
    expect(wrapper).not.toHaveClass('relative');
  });

  it('shows the image of the page head, never the live page', () => {
    const { container } = renderTile(
      site({
        profile_image: '/portrait.jpg',
        preview_url: 'https://grsites.de/_site/vorschau/tok.sig',
        preview: {
          tagline: 'Für Kiel',
          claim: 'Mehr Grün für alle',
          blocks: [
            { id: 'h', type: 'hero', layout: 'vollbild' },
            { id: 'c', type: 'contact', backgroundImageUrl: '/kontakt.jpg' },
          ],
        },
      })
    );
    const cover = coverOf(container);
    expect(
      Array.from(cover!.querySelectorAll('img')).map((img) => img.getAttribute('src'))
    ).toEqual(['/portrait.jpg']);
    expect(cover).not.toHaveTextContent('Mehr Grün für alle');
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('lays a quiet ground without a head image', () => {
    const { container } = renderTile(
      site({ preview: { tagline: '', claim: '', blocks: [{ id: 'h', type: 'hero' }] } })
    );
    const cover = coverOf(container);
    expect(cover).not.toBeNull();
    expect(cover!.querySelector('img')).toBeNull();
    expect(cover).toHaveStyle({ backgroundColor: '#f5f1e9' });
  });
});

describe('SiteTile menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.togglePublish.mockResolvedValue({});
    hoisted.deleteSite.mockResolvedValue(undefined);
    hoisted.renameSite.mockResolvedValue({});
    hoisted.duplicateSite.mockResolvedValue({ site_title: 'Anna Beispiel (Kopie)' });
  });

  it('gives a draft its menu too: edit, share and delete for an admin', async () => {
    renderTile(site());
    const { menu } = await openMenu();
    expect(labels(menu)).toEqual([
      'Bearbeiten',
      'Umbenennen',
      'Duplizieren',
      'Teilen',
      'Website löschen',
    ]);
  });

  it('adds the live page and unpublishing once the site is published', async () => {
    renderTile(site({ is_published: true }));
    const { menu } = await openMenu();
    expect(labels(menu)).toEqual([
      'Bearbeiten',
      'Umbenennen',
      'Duplizieren',
      'Live ansehen',
      'Link kopieren',
      'Teilen',
      'Veröffentlichung zurückziehen',
      'Website löschen',
    ]);
  });

  it('offers an editor only what the role allows', async () => {
    renderTile(site({ role: 'editor', is_published: true }));
    const { menu } = await openMenu();
    expect(labels(menu)).toEqual(['Bearbeiten', 'Umbenennen', 'Live ansehen', 'Link kopieren']);
  });

  it('opens rather than edits for a viewer', async () => {
    renderTile(site({ role: 'viewer' }));
    const { menu } = await openMenu();
    expect(labels(menu)).toEqual(['Öffnen']);
  });

  it('deletes after the confirmation, into the Papierkorb', async () => {
    renderTile(site());
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Website löschen' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Website löschen?' });
    expect(hoisted.deleteSite).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(hoisted.deleteSite).toHaveBeenCalledWith('s1'));
    expect(hoisted.toast.success).toHaveBeenCalledWith(
      'Website gelöscht',
      'Sie liegt 30 Tage im Papierkorb.'
    );
  });

  it('unpublishes after the confirmation', async () => {
    renderTile(site({ is_published: true }));
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Veröffentlichung zurückziehen' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Zurückziehen' }));
    await waitFor(() =>
      expect(hoisted.togglePublish).toHaveBeenCalledWith({ id: 's1', publish: false })
    );
  });

  it('opens the share dialog', async () => {
    renderTile(site());
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Teilen' }));
    expect(await screen.findByRole('dialog', { name: 'Website teilen' })).toBeInTheDocument();
  });

  it('renames with the new title and keeps the button off while nothing changed', async () => {
    renderTile(site());
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Website umbenennen' });
    const field = within(dialog).getByLabelText('Name der Website');
    expect(field).toHaveValue('Anna Beispiel');
    const submit = within(dialog).getByRole('button', { name: 'Umbenennen' });
    expect(submit).toBeDisabled();
    await user.clear(field);
    await user.type(field, '  Anna für den Rat ');
    await user.click(submit);
    await waitFor(() =>
      expect(hoisted.renameSite).toHaveBeenCalledWith({ id: 's1', title: 'Anna für den Rat' })
    );
    expect(hoisted.toast.success).toHaveBeenCalledWith('Website umbenannt');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('duplicates at once and names the copy', async () => {
    renderTile(site());
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Duplizieren' }));
    await waitFor(() => expect(hoisted.duplicateSite).toHaveBeenCalledWith('s1'));
    expect(hoisted.toast.success).toHaveBeenCalledWith(
      'Website dupliziert',
      'Die Kopie heißt „Anna Beispiel (Kopie)“.'
    );
  });

  it('passes the server reason on when duplicating hits the limit', async () => {
    const { SitesApiError } = await import('../utils/errorHandler');
    hoisted.duplicateSite.mockRejectedValue(new SitesApiError(409, 'Du hast bereits 25 Websites.'));
    renderTile(site());
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole('menuitem', { name: 'Duplizieren' }));
    await waitFor(() =>
      expect(hoisted.toast.error).toHaveBeenCalledWith(
        'Duplizieren fehlgeschlagen',
        'Du hast bereits 25 Websites.'
      )
    );
  });
});
