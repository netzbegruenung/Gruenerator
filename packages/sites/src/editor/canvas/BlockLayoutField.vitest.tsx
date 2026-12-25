import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  type SiteDraftActions,
  useDraftActions,
  useDraftReader,
} from '../../draft/SiteDraftContext';
import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { BlockLayoutField } from './BlockLayoutField';
import { imageTarget } from './targets';

const blockOf = (ydoc: Parameters<typeof decodeSiteDraft>[0], id: string) =>
  blocksOf(decodeSiteDraft(ydoc)).find((block) => block.id === id);

const text = (imageUrl?: string): SiteBlock =>
  ({
    id: 'tx',
    type: 'text',
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    ...(imageUrl ? { imageUrl } : {}),
  }) as SiteBlock;

describe('BlockLayoutField', () => {
  it('offers the side of a text picture only once there is one', async () => {
    const empty = renderWithDraft(<BlockLayoutField blockId="tx" />, {
      blocks: [{ id: 'hero', type: 'hero' }, text()],
    });
    expect(screen.queryByText('Bild steht')).toBeNull();
    empty.unmount();

    const { user, ydoc } = renderWithDraft(<BlockLayoutField blockId="tx" />, {
      blocks: [{ id: 'hero', type: 'hero' }, text('https://example.org/a.jpg')],
    });
    expect(screen.getByRole('radio', { name: 'Rechts' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Links' }));
    expect(blockOf(ydoc, 'tx')).toMatchObject({ imagePosition: 'links' });
  });

  it('switches a card grid to two columns and back to the default', async () => {
    const { user, ydoc } = renderWithDraft(<BlockLayoutField blockId="th" />, {
      blocks: [
        { id: 'hero', type: 'hero' },
        { id: 'th', type: 'themes', title: 'Themen', items: [] } as SiteBlock,
      ],
    });
    expect(screen.getByRole('radio', { name: '3 Spalten' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: '2 Spalten' }));
    expect(blockOf(ydoc, 'th')).toMatchObject({ columns: 2 });
    await user.click(screen.getByRole('radio', { name: '3 Spalten' }));
    expect(blockOf(ydoc, 'th')).not.toHaveProperty('columns');
  });

  it('names the article layouts as the create wizard does', async () => {
    const { user, ydoc } = renderWithDraft(<BlockLayoutField blockId="po" />, {
      blocks: [
        { id: 'hero', type: 'hero' },
        { id: 'po', type: 'posts', title: 'Neueste Artikel', count: 3 } as SiteBlock,
      ],
    });
    expect(screen.getByRole('radio', { name: 'Karten' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Liste' }));
    expect(blockOf(ydoc, 'po')).toMatchObject({ columns: 2 });
  });
});

describe('imageTarget for a text block', () => {
  it('adds a picture to the text and removes it again', () => {
    let actions!: SiteDraftActions;
    let readDraft!: ReturnType<typeof useDraftReader>;
    function Grab() {
      actions = useDraftActions();
      readDraft = useDraftReader();
      return null;
    }
    const { ydoc } = renderWithDraft(<Grab />, {
      blocks: [{ id: 'hero', type: 'hero' }, text()],
    });
    const target = imageTarget({ blockId: 'tx', itemId: null, path: null }, readDraft())!;
    expect(target.path).toBe('blocks.tx.imageUrl');
    target.write(actions, readDraft(), { url: 'https://example.org/b.jpg' });
    expect(blockOf(ydoc, 'tx')).toMatchObject({ imageUrl: 'https://example.org/b.jpg' });
    target.write(actions, readDraft(), { url: '' });
    expect(blockOf(ydoc, 'tx')).not.toHaveProperty('imageUrl');
  });
});
