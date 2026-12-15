import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { BlockForm } from './BlockForm';
import { SelectionForm } from './SelectionForm';

interface UploadProps {
  value: string;
  onChange: (url: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
}

/** Latest props of each mounted ImageUpload instance, in mount order. */
const uploads = vi.hoisted(() => ({
  instances: [] as Array<{ id: string; props: UploadProps }>,
}));
vi.mock('../../components/editor/common/ImageUpload', async () => {
  const { useRef } = await import('react');
  return {
    ImageUpload: (props: UploadProps) => {
      const idRef = useRef('');
      if (!idRef.current) {
        idRef.current = `u${uploads.instances.length}`;
        uploads.instances.push({ id: idRef.current, props });
      } else {
        const entry = uploads.instances.find((i) => i.id === idRef.current);
        if (entry) entry.props = props;
      }
      return null;
    },
  };
});
vi.mock('../../components/editor/common/FocalPointPicker', () => ({
  FocalPointPicker: () => null,
}));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaPicker: () => ({ openImagePicker: vi.fn() }),
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false, progress: 0 }),
}));
vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

const CONTACT_ON_PHOTO: SiteBlock = {
  id: 'b',
  type: 'contact',
  title: 'Kontakt',
  backgroundImageUrl: 'https://example.org/a.jpg',
  backgroundFocus: { x: 50, y: 50 },
};
const SELECTION = { blockId: 'b', itemId: null, path: null } as const;
const contactOf = (ydoc: Parameters<typeof decodeSiteDraft>[0]) => {
  const block = blocksOf(decodeSiteDraft(ydoc)).find((entry) => entry.id === 'b');
  return block?.type === 'contact' ? block : undefined;
};
const blocks = (block: SiteBlock): SiteBlock[] => [
  { id: 'hero', type: 'hero' } as SiteBlock,
  block,
];

beforeEach(() => {
  uploads.instances.length = 0;
});

describe('SelectionForm image panel for photo blocks', () => {
  it('asks before removing the photo also via the toolbar Bild panel', async () => {
    const { user, ydoc } = renderWithDraft(<SelectionForm selection={SELECTION} panel="image" />, {
      blocks: blocks(CONTACT_ON_PHOTO),
    });
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: 'https://example.org/a.jpg' });
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    await user.click(await screen.findByRole('button', { name: 'Entfernen' }));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '' });
    expect(contactOf(ydoc)?.backgroundFocus).toBeUndefined();
  });

  it('drops a late toolbar-panel upload after the photo was removed via the block form', async () => {
    const { user, ydoc } = renderWithDraft(
      <>
        <SelectionForm selection={SELECTION} panel="image" />
        <BlockForm blockId="b" />
      </>,
      { blocks: blocks(CONTACT_ON_PHOTO) }
    );
    // Upload starts in the toolbar panel's background field (first mounted instance).
    const panelUpload = uploads.instances[0]!;
    expect(panelUpload.props.value).toBe('https://example.org/a.jpg');
    act(() => panelUpload.props.onUploadStateChange?.(true));
    // The photo is removed through the block form (second instance) and confirmed.
    const farbe = screen.getAllByRole('radio', { name: 'Farbe' });
    await user.click(farbe[1]!);
    await user.click(await screen.findByRole('button', { name: 'Entfernen' }));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '' });
    // The upload completes only now: the confirmed colour mode must survive.
    act(() => panelUpload.props.onChange('/api/share/lateUpload/preview'));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '' });
  });

  it('lets the last-started upload win when two uploads race across the editing paths', () => {
    const { ydoc } = renderWithDraft(
      <>
        <SelectionForm selection={SELECTION} panel="image" />
        <BlockForm blockId="b" />
      </>,
      { blocks: blocks(CONTACT_ON_PHOTO) }
    );
    const [panel, form] = uploads.instances;
    // Upload A starts in the toolbar panel, upload B in the block form.
    act(() => panel!.props.onUploadStateChange?.(true));
    act(() => form!.props.onUploadStateChange?.(true));
    // B completes first and wins.
    act(() => form!.props.onChange('/api/share/newerImage/preview'));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '/api/share/newerImage/preview' });
    // A completes late and must not overwrite B.
    act(() => panel!.props.onChange('/api/share/oldUpload/preview'));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '/api/share/newerImage/preview' });
  });
});
