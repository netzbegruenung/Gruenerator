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
  it('offers portrait, full photo and card, and the claim only with a photo layout', async () => {
    const { user } = renderWithDraft(
      <QueryClientProvider client={new QueryClient()}>
        <HeroSectionEditor blockId="hero" />
      </QueryClientProvider>,
      page('portrait')
    );
    for (const name of ['Porträt', 'Vollbild', 'Karte']) {
      expect(screen.getByRole('radio', { name })).toBeInTheDocument();
    }
    expect(screen.queryByText('Spruch')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Karte' }));
    expect(await screen.findByText('Spruch')).toBeInTheDocument();
  });

  it('says that the tagline steps back while the claim shows', () => {
    const claim = {
      type: 'doc' as const,
      content: [
        { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Für alle' }] },
      ],
    };
    const view = (draft: object) =>
      renderWithDraft(
        <QueryClientProvider client={new QueryClient()}>
          <HeroSectionEditor blockId="hero" />
        </QueryClientProvider>,
        draft
      );
    const hint = /solange der Spruch/;
    const photo = 'https://example.org/foto.jpg';
    const { unmount } = view({
      profile_image: photo,
      blocks: [{ id: 'hero', type: 'hero', layout: 'karte', claim }],
    });
    expect(screen.getByText(hint)).toBeInTheDocument();
    unmount();
    view({ profile_image: photo, blocks: [{ id: 'hero', type: 'hero', layout: 'karte' }] });
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });
});
