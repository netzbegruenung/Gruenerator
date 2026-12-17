import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { ImageAtCanvas } from './ImageAtCanvas';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

const hero = blocksOf(BASE_DRAFT).find((block) => block.type === 'hero')!;

describe('ImageAtCanvas', () => {
  it('opens the image menu right away, and a position is written to the draft', async () => {
    const image = document.createElement('img');
    document.body.append(image);
    const { user, ydoc } = renderWithDraft(
      <ImageAtCanvas image={image} selection={{ blockId: hero.id, itemId: null, path: null }} />,
      { profile_image: '/a.png' }
    );
    expect(screen.getByRole('menuitem', { name: 'Bild ändern' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Entfernen' })).toBeInTheDocument();
    // By keyboard: the submenu opens to the right, its first place is „Oben links“.
    screen.getByRole('menuitem', { name: /Position/ }).focus();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByRole('menuitemradio', { name: 'Oben links' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(decodeSiteDraft(ydoc).profileImageFocus).toEqual({ x: 0, y: 0 });
    image.remove();
  });
});
