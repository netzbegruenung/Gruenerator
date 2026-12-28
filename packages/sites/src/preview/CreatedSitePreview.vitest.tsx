import { buildSitePreviewSnapshot } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSiteByHandle = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ sites: { getSiteByHandle } }),
}));
vi.mock('./ScaledSitePreview', () => ({
  ScaledSitePreview: ({
    snapshot,
    viewport,
  }: {
    snapshot: { site_title: string };
    viewport: { width: number };
  }) => (
    <div data-testid="page" data-width={viewport.width}>
      {snapshot.site_title}
    </div>
  ),
}));

import { BASE_DRAFT } from '../draft/testDoc';

import { CreatedSitePreview } from './CreatedSitePreview';

/** The row a freshly created site answers with. */
const row = (format?: { kind: 'card'; design: 'karte' }) => ({
  site_title: 'Kim Beispiel',
  tagline: '',
  profile_image: '',
  theme: 'hell',
  contact_email: '',
  contact_phone: '',
  social_links: {},
  sections: { ...(BASE_DRAFT.sections as object), ...(format ? { format } : {}) },
  legal: null,
});

function renderPreview() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <CreatedSitePreview handle="kim" locale="de-DE" />
    </QueryClientProvider>
  );
}

beforeEach(() => vi.clearAllMocks());

describe('CreatedSitePreview', () => {
  it('has a row the snapshot builder accepts', () => {
    expect(() => buildSitePreviewSnapshot(row(), 'de-DE')).not.toThrow();
  });

  it('draws a website at desktop width', async () => {
    getSiteByHandle.mockResolvedValue({ status: 200, body: { site: row(), locale: 'de-DE' } });
    const view = renderPreview();
    const page = await view.findByTestId('page');
    expect(page).toHaveTextContent('Kim Beispiel');
    expect(page).toHaveAttribute('data-width', '1280');
  });

  it('draws a card at phone width', async () => {
    getSiteByHandle.mockResolvedValue({
      status: 200,
      body: { site: row({ kind: 'card', design: 'karte' }) },
    });
    const view = renderPreview();
    expect(await view.findByTestId('page')).toHaveAttribute('data-width', '390');
  });

  it.each([404, 403])('draws nothing on %i', async (status) => {
    getSiteByHandle.mockResolvedValue({ status, body: { error: 'nein' } });
    const view = renderPreview();
    await waitFor(() => expect(getSiteByHandle).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(view.container).toBeEmptyDOMElement();
  });
});
