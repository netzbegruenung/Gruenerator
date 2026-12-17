import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { CanvasMenuAt, HeaderMenuAt } from './CanvasMenu';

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
    // Change first, then where the crop sits; removing comes last.
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Bild ändern…',
      'PositionMitte',
      'Bild entfernen',
    ]);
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
    expect(screen.getByRole('menuitem', { name: /bearbeiten…$/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Baustein löschen' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Bild ändern…' })).toBeNull();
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

  it('groups a card above its block, and deleting the block comes last', async () => {
    const empty = { type: 'doc' as const, content: [] };
    const items = ['Eins', 'Zwei'].map((title, i) => ({
      id: `t${i}`,
      title,
      imageUrl: '',
      content: empty,
    }));
    const { user, ydoc } = renderWithDraft(
      <CanvasMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image: null, block: true }}
        selection={{ blockId: 'th', itemId: 't0', path: null }}
      />,
      {
        blocks: [
          { id: 'hero', type: 'hero' },
          { id: 'th', type: 'themes', items },
        ],
      }
    );
    expect(screen.getByRole('group', { name: 'Thema 1' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Nach links' })).toHaveAttribute('data-disabled');
    expect(screen.getAllByRole('menuitem').at(-1)).toHaveTextContent('Baustein löschen');
    await user.click(screen.getByRole('menuitem', { name: 'Nach rechts' }));
    const moved = blocksOf(decodeSiteDraft(ydoc)).find((block) => block.id === 'th');
    expect(moved?.type === 'themes' ? moved.items.map((item) => item.id) : []).toEqual([
      't1',
      't0',
    ]);
  });

  it('offers the menu settings on a right-click on the header', async () => {
    const { user } = renderWithDraft(
      <HeaderMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image: null, block: false, header: true }}
      />
    );
    await user.click(screen.getByRole('menuitem', { name: 'Menü bearbeiten…' }));
    expect(useEditorStore.getState()).toMatchObject({
      sidebarTab: 'einstellungen',
      focusedField: { panel: 'settings', path: 'nav' },
    });
  });

  // The menu sits on glass (backdrop-filter): a submenu inside it would be clipped to its box
  // and look like nothing opened. Both submenus must hang in their own portal.
  it('opens „Aussehen“ and „Position“ outside the menu, so the glass cannot clip them', async () => {
    const image = document.createElement('img');
    document.body.append(image);
    const { user } = renderWithDraft(
      <CanvasMenuAt
        doc={document}
        menu={{ x: 10, y: 10, image, block: true }}
        selection={{ blockId: hero.id, itemId: null, path: null }}
      />,
      { profile_image: '/a.png' }
    );
    const menu = screen.getAllByRole('menu')[0]!;
    for (const [trigger, choice] of [
      [/Aussehen/, 'Porträt'],
      [/Position/, 'Oben links'],
    ] as const) {
      await user.click(screen.getByRole('menuitem', { name: trigger }));
      const item = await screen.findByRole('menuitemradio', { name: choice });
      expect(menu.contains(item)).toBe(false);
      await user.keyboard('{ArrowLeft}');
    }
    image.remove();
  });
});
