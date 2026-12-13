import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { HeroChooser } from './HeroChooser';

const page = { blocks: [{ id: 'hero', type: 'hero' as const }] };
const layoutOf = (ydoc: Parameters<typeof decodeSiteDraft>[0]) => {
  const hero = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'hero');
  return hero?.type === 'hero' ? (hero.layout ?? 'portrait') : null;
};
const open = (onClose = vi.fn(), draft: object = page) => {
  const result = renderWithDraft(
    <QueryClientProvider client={new QueryClient()}>
      <HeroChooser open onClose={onClose} />
    </QueryClientProvider>,
    draft
  );
  return { ...result, onClose };
};

describe('HeroChooser', () => {
  it('offers the three layouts and takes the chosen one', async () => {
    const { user, ydoc, onClose } = open();
    expect(
      screen.getByRole('dialog', { name: 'Wie soll deine Seite oben aussehen?' })
    ).toBeVisible();
    await user.click(screen.getByRole('radio', { name: /Karte/ }));
    await user.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(layoutOf(ydoc)).toBe('karte');
    expect(onClose).toHaveBeenCalled();
  });

  it('leaves the page as it is when put off', async () => {
    const { user, ydoc, onClose } = open();
    await user.click(screen.getByRole('radio', { name: /Vollbild/ }));
    await user.click(screen.getByRole('button', { name: 'Später' }));
    expect(layoutOf(ydoc)).toBe('portrait');
    expect(onClose).toHaveBeenCalled();
  });

  it('says that the photo layouts show the claim when there is none yet', async () => {
    const { user } = open(vi.fn(), { ...page, profile_image: 'https://example.org/foto.jpg' });
    expect(screen.getByText('Wähle eine Variante.')).toBeVisible();
    await user.click(screen.getByRole('radio', { name: /Karte/ }));
    expect(screen.getByText(/zeigen deinen Spruch/)).toBeVisible();
  });
});
