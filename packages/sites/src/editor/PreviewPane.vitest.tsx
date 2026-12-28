import { buildSiteSnapshot, siteDraftToSnapshotSource } from '@gruenerator/contracts';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../preview/SitePreviewFrame', () => ({
  SitePreviewFrame: ({
    snapshot,
    title,
    pageId,
    onPageLink,
    onFrameDocument,
  }: {
    snapshot: { site_title: string };
    title: string;
    pageId?: string | null;
    onPageLink?: (pageId: string) => void;
    onFrameDocument?: (doc: Document | null) => void;
  }) => (
    <div data-testid="frame" data-title={title} data-page={pageId ?? ''}>
      {snapshot.site_title}
      <span data-field="contact_phone" ref={(el) => onFrameDocument?.(el?.ownerDocument ?? null)}>
        030
      </span>
      <button type="button" onClick={() => onPageLink?.('pg2')}>
        Link zur Unterseite
      </button>
    </div>
  ),
}));
// The canvas asks the blog for its published articles; none here.
vi.mock('../blog/blogApi', () => ({ useLatestPostsPreview: () => [] }));
// The page bar has its own tests (floating/PageDock.vitest.tsx).
vi.mock('./floating/PageDock', () => ({ PageDock: () => null }));
vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));
vi.mock('../preview/usePreviewInteractions', () => ({
  usePreviewSelection: () => {},
  usePreviewHighlight: () => {},
  usePreviewInsertMark: () => {},
}));

import { BASE_DRAFT } from '../draft/testDoc';
import { type SiteData } from '../hooks/useSite';
import { useEditorStore } from '../stores/editorStore';
import { renderWithDraft } from '../test/renderWithDraft';

import { LivePreview, PreviewPane } from './SiteEditor';

const LEGAL = {
  name: 'Anna',
  street: 'Weg 1',
  postal_code: '10115',
  city: 'Berlin',
  email: 'a@example.org',
};

function liveSnapshot() {
  const built = buildSiteSnapshot(
    siteDraftToSnapshotSource({ ...BASE_DRAFT, site_title: 'Alter Stand' }, LEGAL),
    'de-DE'
  );
  if (!built.ok) throw new Error('fixture invalid');
  return built.snapshot;
}

function published(): SiteData {
  return {
    id: 's1',
    subdomain: 'anna',
    legal: LEGAL,
    published_snapshot: liveSnapshot(),
  } as SiteData;
}

describe('PreviewPane', () => {
  it('edits the draft', () => {
    renderWithDraft(<PreviewPane site={published()} device="desktop" />);
    expect(screen.getByTestId('frame')).toHaveTextContent('Mustermensch');
  });

  it('renders the current page and switches when the frame reports a page link', async () => {
    useEditorStore.setState({ pageId: null });
    const draft = {
      pages: [
        ...BASE_DRAFT.pages,
        { id: 'pg2', slug: 'ueber-mich', title: 'Über mich', blocks: [] },
      ],
    };
    const { user } = renderWithDraft(<PreviewPane site={published()} device="desktop" />, draft);
    expect(screen.getByTestId('frame')).toHaveAttribute('data-page', BASE_DRAFT.pages[0]!.id);
    await user.click(screen.getByRole('button', { name: 'Link zur Unterseite' }));
    expect(useEditorStore.getState().pageId).toBe('pg2');
    expect(screen.getByTestId('frame')).toHaveAttribute('data-page', 'pg2');
    useEditorStore.setState({ pageId: null });
  });

  it('opens the settings for a field of a form, which the page cannot edit itself', async () => {
    useEditorStore.setState({ focusedField: null, sidebarTab: null });
    const { user } = renderWithDraft(<PreviewPane site={published()} device="desktop" />, {
      format: { kind: 'card', design: 'karte' },
    });
    await user.click(screen.getByText('030'));
    expect(useEditorStore.getState()).toMatchObject({
      sidebarTab: 'einstellungen',
      focusedField: { panel: 'settings', path: 'contact_phone' },
    });
  });

  it('narrows the canvas to the chosen device', () => {
    const { container } = renderWithDraft(<PreviewPane site={published()} device="phone" />);
    expect(container.querySelector('[data-device="phone"]')).toHaveStyle({ width: '375px' });
  });
});

describe('LivePreview', () => {
  it('shows the published snapshot, and home while the draft page is not live yet', () => {
    useEditorStore.setState({ pageId: 'pg2' });
    renderWithDraft(<LivePreview site={published()} published={liveSnapshot()} />, {
      pages: [...BASE_DRAFT.pages, { id: 'pg2', slug: 'neu', title: 'Neu', blocks: [] }],
    });
    expect(screen.getByTestId('frame')).toHaveTextContent('Alter Stand');
    expect(screen.getByTestId('frame')).toHaveAttribute('data-title', 'Live-Stand der Website');
    expect(screen.getByTestId('frame')).toHaveAttribute('data-page', '');
    useEditorStore.setState({ pageId: null });
  });
});
