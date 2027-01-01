import { LinkedArticleError } from '@gruenerator/shared/media-library';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../test-utils';

const api = vi.hoisted(() => ({
  siteBlog: { getPostOfDocument: vi.fn(), getSitePost: vi.fn(), deleteSitePost: vi.fn() },
}));
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => api,
}));

import { LinkedArticleDialog } from './LinkedArticleDialog';

const SENTENCE = 'Dieses Dokument ist ein Artikel auf Anna Grün. Lösche zuerst den Artikel.';
const refusal = new LinkedArticleError('d1', SENTENCE);
const owned = (status: 'draft' | 'published', siteTrashed = false) => ({
  status: 200,
  body: {
    post: null,
    ownedArticle: { siteId: 's1', postId: 'p1', siteTitle: 'Anna', siteTrashed, status },
  },
});

// The dialog loads the button lazily; the first import can outlast `findByRole` in CI.
beforeAll(() => import('@gruenerator/sites/blog/BlogPanel'), 30_000);
beforeEach(() => vi.resetAllMocks());

describe('LinkedArticleDialog', () => {
  it('zeigt den Satz des Servers und bietet der Besitzerin „Artikel löschen“ für einen Entwurf', async () => {
    api.siteBlog.getPostOfDocument.mockResolvedValue(owned('draft'));
    api.siteBlog.deleteSitePost.mockResolvedValue({ status: 204 });
    const onClose = vi.fn();
    renderWithProviders(<LinkedArticleDialog refusal={refusal} onClose={onClose} />);
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Artikel löschen' }));
    expect(await axe(document.body)).toHaveNoViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Artikel löschen' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.siteBlog.deleteSitePost).toHaveBeenCalledExactlyOnceWith({
      params: { id: 's1', postId: 'p1' },
      body: {},
    });
  });

  it('findet den Entwurf auch mit einer Rolle auf der Website', async () => {
    api.siteBlog.getPostOfDocument.mockResolvedValue({
      status: 200,
      body: {
        post: { siteId: 's1', postId: 'p1', siteTitle: 'Anna', subdomain: 'anna', role: 'editor' },
        ownedArticle: null,
      },
    });
    api.siteBlog.getSitePost.mockResolvedValue({
      status: 200,
      body: { post: { status: 'draft' } },
    });
    renderWithProviders(<LinkedArticleDialog refusal={refusal} onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Artikel löschen' })).toBeInTheDocument();
  });

  it('bietet „Artikel löschen“ an, wenn die Website im Papierkorb liegt', async () => {
    api.siteBlog.getPostOfDocument.mockResolvedValue(owned('published', true));
    renderWithProviders(<LinkedArticleDialog refusal={refusal} onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Artikel löschen' })).toBeInTheDocument();
  });

  it('bietet nichts an, solange der Artikel online ist', async () => {
    api.siteBlog.getPostOfDocument.mockResolvedValue(owned('published'));
    renderWithProviders(<LinkedArticleDialog refusal={refusal} onClose={vi.fn()} />);
    await waitFor(() => expect(api.siteBlog.getPostOfDocument).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Artikel löschen' })).toBeNull();
  });
});
