import { act, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesPaths: () => ({
    site: (handle: string) => `/sites/${handle}`,
    blog: (handle: string) => `/sites/${handle}/blog`,
  }),
}));

import { BASE_DRAFT } from '../draft/testDoc';
import { useEditorPrefs } from '../stores/editorPrefsStore';
import { useEditorStore } from '../stores/editorStore';
import { renderWithDraft } from '../test/renderWithDraft';

import { SiteNameMenu, type SiteNavigation } from './SiteNameMenu';

const NAV: SiteNavigation = {
  handle: 'anna',
  hasBlog: false,
  hasLanguages: false,
  blogOpen: false,
};
const SUBPAGE = {
  pages: [...BASE_DRAFT.pages, { id: 'p2', slug: 'themen', title: 'Themen', blocks: [] }],
};

function Address() {
  return <output aria-label="Adresse">{useLocation().pathname}</output>;
}

const setup = (
  nav: Partial<SiteNavigation> = {},
  draft: Parameters<typeof renderWithDraft>[1] = {},
  props: { editable?: boolean } = {}
) =>
  renderWithDraft(
    <MemoryRouter initialEntries={[nav.blogOpen ? '/sites/anna/blog' : '/sites/anna']}>
      <SiteNameMenu nav={{ ...NAV, ...nav }} {...props} />
      <Address />
    </MemoryRouter>,
    draft
  );
const trigger = () => screen.getByRole('button', { name: 'Mustermensch' });
const address = () => screen.getByRole('status', { name: 'Adresse' });

describe('SiteNameMenu', () => {
  afterEach(() => {
    useEditorStore.setState({ dockMenu: null, sidebarTab: null, pageId: null, focusedField: null });
    useEditorPrefs.setState({ multiPage: false });
  });

  it('is only the name on a one-pager without extras, and for viewers', () => {
    const first = setup();
    expect(screen.getByText('Mustermensch')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    first.unmount();
    setup({ hasBlog: true }, SUBPAGE, { editable: false });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows only what is in use', async () => {
    const { user } = setup({ hasBlog: true });
    await user.click(trigger());
    expect(screen.getByRole('button', { name: 'Startseite' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('button', { name: 'Blog' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sprachen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unterseite hinzufügen' })).toBeNull();
  });

  it('switches the page and closes', async () => {
    const { user, container } = setup({ hasBlog: true, hasLanguages: true }, SUBPAGE);
    await user.click(trigger());
    expect(await axe(container)).toHaveNoViolations();
    await user.click(
      within(screen.getByRole('list', { name: 'Seiten der Website' })).getByRole('button', {
        name: 'Themen',
      })
    );
    expect(useEditorStore.getState()).toMatchObject({ pageId: 'p2', dockMenu: null });
  });

  it('leads to the blog and from there back to a page', async () => {
    const first = setup({ hasBlog: true });
    await first.user.click(trigger());
    await first.user.click(screen.getByRole('button', { name: 'Blog' }));
    expect(address()).toHaveTextContent('/sites/anna/blog');
    first.unmount();

    const { user } = setup({ hasBlog: true, blogOpen: true });
    await user.click(trigger());
    expect(screen.getByRole('button', { name: 'Blog' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('button', { name: 'Startseite' }));
    expect(address()).toHaveTextContent(/^\/sites\/anna$/);
  });

  it('opens the languages', async () => {
    const { user } = setup({ hasLanguages: true });
    await user.click(trigger());
    await user.click(screen.getByRole('button', { name: 'Sprachen' }));
    expect(useEditorStore.getState()).toMatchObject({ sidebarTab: 'sprachen', dockMenu: null });
  });

  it('opens on the page settings when a publish issue points at a page field', () => {
    setup({}, SUBPAGE);
    act(() => useEditorStore.getState().focusPath('page', 'pages.p2.slug'));
    expect(screen.getByLabelText('Pfad')).toHaveValue('themen');
  });
});
