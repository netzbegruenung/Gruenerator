import { removeSitePage } from '@gruenerator/contracts/site-ydoc';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BASE_DRAFT } from '../draft/testDoc';
import { useEditorStore } from '../stores/editorStore';
import { renderWithDraft } from '../test/renderWithDraft';

import { useCurrentPage, useSyncCurrentPage } from './useCurrentPage';

function Probe() {
  useSyncCurrentPage();
  const page = useCurrentPage();
  return <p data-testid="page">{page.title || 'Startseite'}</p>;
}

const about = {
  id: 'p2',
  slug: 'ueber-mich',
  title: 'Über mich',
  blocks: [{ id: 'q1', type: 'quote' as const, text: '', author: '', role: '' }],
};
const draft = { pages: [...BASE_DRAFT.pages, about] };
const reset = () => useEditorStore.setState({ pageId: null, selection: null });

describe('useCurrentPage', () => {
  beforeEach(reset);
  afterEach(reset);

  it('shows home by default and the chosen page after a switch', () => {
    renderWithDraft(<Probe />, draft);
    expect(screen.getByTestId('page')).toHaveTextContent('Startseite');
    act(() => useEditorStore.getState().setPage('p2'));
    expect(screen.getByTestId('page')).toHaveTextContent('Über mich');
  });

  it('falls back to home when the page is removed', () => {
    useEditorStore.setState({ pageId: 'p2' });
    const { ydoc } = renderWithDraft(<Probe />, draft);
    expect(screen.getByTestId('page')).toHaveTextContent('Über mich');
    act(() => {
      removeSitePage(ydoc, 'p2');
    });
    expect(screen.getByTestId('page')).toHaveTextContent('Startseite');
    expect(useEditorStore.getState().pageId).toBeNull();
  });

  it('follows a selected block to the page it lives on', () => {
    renderWithDraft(<Probe />, draft);
    act(() => useEditorStore.getState().select({ blockId: 'q1', itemId: null, path: null }));
    expect(useEditorStore.getState().pageId).toBe('p2');
    expect(useEditorStore.getState().selection?.blockId).toBe('q1');
  });

  it('jumps to the page of a publish issue on its path', () => {
    renderWithDraft(<Probe />, draft);
    act(() => useEditorStore.getState().focusPath('page', 'pages.p2.slug'));
    const state = useEditorStore.getState();
    expect(state.pageId).toBe('p2');
    expect(state.sidebarTab).toBeNull();
    expect(state.dockMenu).toBe('pages');
    expect(state.focusedField).toEqual({ panel: 'page', path: 'pages.p2.slug' });
    expect(screen.getByTestId('page')).toHaveTextContent('Über mich');
  });
});
