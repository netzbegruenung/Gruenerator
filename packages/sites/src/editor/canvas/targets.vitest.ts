import { decodeSiteDraft, seedSiteDoc, setSiteBlockField } from '@gruenerator/contracts/site-ydoc';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { type SiteDraftActions } from '../../draft/SiteDraftContext';
import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { type EditorSelection } from '../../stores/editorStore';

import { bannerImage, imageTarget } from './targets';

const CONTACT = blocksOf(BASE_DRAFT).find((block) => block.type === 'contact')!.id;
const BANNER = blocksOf(BASE_DRAFT).find((block) => block.type === 'heroImage')!.id;
const SELECTION: EditorSelection = { blockId: CONTACT, itemId: null, path: null };

function setup() {
  const ydoc = new Y.Doc();
  seedSiteDoc(ydoc, BASE_DRAFT, new Date().toISOString());
  const setBlockField = vi.fn();
  const actions = { setBlockField } as unknown as SiteDraftActions;
  return { ydoc, setBlockField, actions };
}

describe('contact image target (toolbar Bild)', () => {
  it('resets the focus when the photo changes or is removed, keeps it when only set', () => {
    const { ydoc, setBlockField, actions } = setup();
    setSiteBlockField(ydoc, CONTACT, 'contact', {
      backgroundImageUrl: 'https://example.org/a.jpg',
      backgroundFocus: { x: 25, y: 75 },
    });
    const target = imageTarget(SELECTION, decodeSiteDraft(ydoc));
    expect(target?.path).toBe(`blocks.${CONTACT}.backgroundImageUrl`);

    // A new photo starts without the old crop.
    target!.write(actions, decodeSiteDraft(ydoc), { url: 'https://example.org/b.jpg' });
    expect(setBlockField).toHaveBeenLastCalledWith(CONTACT, 'contact', {
      backgroundImageUrl: 'https://example.org/b.jpg',
      backgroundFocus: null,
    });
    // An explicit focus wins over the reset.
    target!.write(actions, decodeSiteDraft(ydoc), {
      url: 'https://example.org/c.jpg',
      focus: { x: 0, y: 0 },
    });
    expect(setBlockField).toHaveBeenLastCalledWith(CONTACT, 'contact', {
      backgroundImageUrl: 'https://example.org/c.jpg',
      backgroundFocus: { x: 0, y: 0 },
    });
    // Removing the photo clears the focus too.
    target!.write(actions, decodeSiteDraft(ydoc), { url: '' });
    expect(setBlockField).toHaveBeenLastCalledWith(CONTACT, 'contact', {
      backgroundImageUrl: '',
      backgroundFocus: null,
    });
    // Setting only the focus leaves the url alone.
    target!.write(actions, decodeSiteDraft(ydoc), { focus: { x: 100, y: 100 } });
    expect(setBlockField).toHaveBeenLastCalledWith(CONTACT, 'contact', {
      backgroundFocus: { x: 100, y: 100 },
    });
  });

  it('hero-image target: a new url resets the focus, removal clears it too', () => {
    const { ydoc, setBlockField, actions } = setup();
    setSiteBlockField(ydoc, BANNER, 'heroImage', {
      imageUrl: 'https://example.org/a.jpg',
      imageFocus: { x: 25, y: 75 },
    });
    const target = bannerImage(BANNER);
    expect(target.path).toBe(`blocks.${BANNER}.imageUrl`);
    target.write(actions, decodeSiteDraft(ydoc), { url: 'https://example.org/b.jpg' });
    expect(setBlockField).toHaveBeenLastCalledWith(BANNER, 'heroImage', {
      imageUrl: 'https://example.org/b.jpg',
      imageFocus: null,
    });
    target.write(actions, decodeSiteDraft(ydoc), { url: '' });
    expect(setBlockField).toHaveBeenLastCalledWith(BANNER, 'heroImage', {
      imageUrl: '',
      imageFocus: null,
    });
  });
});
