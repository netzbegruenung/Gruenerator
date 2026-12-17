import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { CanvasMenuAt } from './CanvasMenu';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

const hero = blocksOf(BASE_DRAFT).find((block) => block.type === 'hero')!;

describe('CanvasMenuAt', () => {
  it('opens the image menu right away, and a position is written to the draft', async () => {
    const image = document.createElement('img');
    document.body.append(image);
    const { user, ydoc } = renderWithDraft(
      <CanvasMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image, block: false }}
        selection={{ blockId: hero.id, itemId: null, path: null }}
      />,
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

  it('adds the block commands on a right-click, without moving the pinned profile', () => {
    renderWithDraft(
      <CanvasMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image: null, block: true }}
        selection={{ blockId: hero.id, itemId: null, path: null }}
      />
    );
    expect(screen.getByRole('menuitem', { name: /bearbeiten$/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Löschen' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Bild ändern' })).toBeNull();
  });

  it('switches the look of the head from the right-click menu', async () => {
    const { user, ydoc } = renderWithDraft(
      <CanvasMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image: null, block: true }}
        selection={{ blockId: hero.id, itemId: null, path: null }}
      />
    );
    screen.getByRole('menuitem', { name: /Aussehen/ }).focus();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByRole('menuitemradio', { name: 'Porträt' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const head = blocksOf(decodeSiteDraft(ydoc)).find((block) => block.id === hero.id);
    expect(head).toMatchObject({ layout: 'karte' });
  });
});
