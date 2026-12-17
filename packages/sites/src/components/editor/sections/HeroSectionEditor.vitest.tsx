import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { renderWithDraft } from '../../../test/renderWithDraft';

import { HeroSectionEditor } from './HeroSectionEditor';

const page = (layout: 'portrait' | 'karte') => ({
  blocks: [{ id: 'hero', type: 'hero' as const, layout }],
});

describe('HeroSectionEditor', () => {
  const view = (layout: 'portrait' | 'karte') =>
    renderWithDraft(
      <QueryClientProvider client={new QueryClient()}>
        <HeroSectionEditor blockId="hero" />
      </QueryClientProvider>,
      page(layout)
    );

  it('keeps only what the page cannot edit: the claim on a photo look', () => {
    view('portrait');
    // Social media belongs to the contact block.
    expect(screen.queryByLabelText('Instagram')).not.toBeInTheDocument();
    expect(screen.queryByText('Spruch')).not.toBeInTheDocument();
    // Name, tagline, portrait and look are edited on the page and from the toolbar.
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Karte' })).not.toBeInTheDocument();
  });

  it('offers the claim on a photo look', async () => {
    view('karte');
    expect(await screen.findByText('Spruch')).toBeInTheDocument();
  });
});
