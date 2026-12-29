import { type SitePost } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  siteBlog: { previewSitePost: vi.fn() },
  sites: { getSiteByHandle: vi.fn() },
}));
vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => api }));
vi.mock('../preview/SitePreviewFrame', () => ({
  SitePreviewFrame: () => <p>Alter Text</p>,
}));

import { BASE_DRAFT } from '../draft/testDoc';

import { ArticlePreview } from './ArticlePreview';

const post = { id: 'p1', siteId: 's1', categories: [], tags: [] } as unknown as SitePost;

describe('ArticlePreview', () => {
  it('never shows an older text as the current one', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['sites', 'blog', 's1', 'preview', 'p1'], {
      post: { title: 'T' },
      problems: [],
      notices: [],
    });
    api.sites.getSiteByHandle.mockResolvedValue({
      status: 200,
      body: { site: BASE_DRAFT, locale: 'de-DE' },
    });
    api.siteBlog.previewSitePost.mockResolvedValue({ status: 503, body: { error: 'x' } });
    render(
      <QueryClientProvider client={client}>
        <ArticlePreview post={post} handle="anna" />
      </QueryClientProvider>
    );
    expect(
      await screen.findByText('Die Vorschau ist gerade nicht erreichbar.')
    ).toBeInTheDocument();
    expect(screen.queryByText('Alter Text')).toBeNull();
  });
});
