import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

const picker = vi.hoisted(() => ({ openImagePicker: vi.fn() }));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaPicker: () => ({ openImagePicker: picker.openImagePicker }),
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false, progress: 0 }),
}));

const upload = vi.hoisted(() => ({
  props: null as null | { value: string; onChange: (url: string) => void },
}));
vi.mock('../../components/editor/common/ImageUpload', () => ({
  ImageUpload: (props: { value: string; onChange: (url: string) => void }) => {
    upload.props = props;
    return null;
  },
}));
vi.mock('../../components/editor/common/FocalPointPicker', () => ({
  FocalPointPicker: () => null,
}));

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { ContactBackgroundField } from './ContactBackgroundField';

const PLAIN: SiteBlock[] = [
  { id: 'hero', type: 'hero' },
  { id: 'contact', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
];
const ON_PHOTO: SiteBlock[] = [
  PLAIN[0]!,
  {
    id: 'contact',
    type: 'contact',
    title: 'Kontakt',
    backgroundImageUrl: 'https://example.org/a.jpg',
    backgroundFocus: { x: 50, y: 50 },
  },
];
const contactOf = (ydoc: Parameters<typeof decodeSiteDraft>[0]) => {
  const block = blocksOf(decodeSiteDraft(ydoc)).find((entry) => entry.id === 'contact');
  return block?.type === 'contact' ? block : undefined;
};

describe('ContactBackgroundField', () => {
  it('derives the mode from the URL and shows the colour choices in Farbe mode', async () => {
    const { user, ydoc } = renderWithDraft(<ContactBackgroundField blockId="contact" />, {
      blocks: PLAIN,
    });
    expect(screen.getByRole('radio', { name: 'Farbe' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Bild' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Creme' }));
    expect(contactOf(ydoc)).toMatchObject({ background: 'hell', backgroundImageUrl: '' });
  });

  it('shows the image editor in Bild mode when a photo is set', () => {
    renderWithDraft(<ContactBackgroundField blockId="contact" />, { blocks: ON_PHOTO });
    expect(screen.getByRole('radio', { name: 'Bild' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Automatisch' })).toBeNull();
    expect(upload.props?.value).toBe('https://example.org/a.jpg');
  });

  it('opens the image picker directly when Bild is chosen with an empty URL; cancel changes nothing', async () => {
    const { user, ydoc } = renderWithDraft(<ContactBackgroundField blockId="contact" />, {
      blocks: PLAIN,
    });
    await user.click(screen.getByRole('radio', { name: 'Bild' }));
    expect(picker.openImagePicker).toHaveBeenCalledTimes(1);
    const choose = picker.openImagePicker.mock.calls[0]![0] as (items: unknown[]) => void;
    choose([]);
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '' });
    choose([{ mediaUrl: 'https://example.org/b.jpg', shareToken: 'tok' }]);
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: 'https://example.org/b.jpg' });
    expect(contactOf(ydoc)?.backgroundFocus).toBeUndefined();
  });

  it('asks before dropping a photo for a colour and clears image and focus together', async () => {
    const { user, ydoc } = renderWithDraft(<ContactBackgroundField blockId="contact" />, {
      blocks: ON_PHOTO,
    });
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: 'https://example.org/a.jpg' });
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    await user.click(await screen.findByRole('button', { name: 'Entfernen' }));
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: '' });
    expect(contactOf(ydoc)?.backgroundFocus).toBeUndefined();
    // Farbe mode now shows the colour choices; the last chosen colour or Automatisch applies.
    expect(screen.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
  });

  it('resets the old focus when the photo is replaced', async () => {
    const { ydoc } = renderWithDraft(<ContactBackgroundField blockId="contact" />, {
      blocks: ON_PHOTO,
    });
    upload.props!.onChange('https://example.org/new.jpg');
    expect(contactOf(ydoc)).toMatchObject({ backgroundImageUrl: 'https://example.org/new.jpg' });
    expect(contactOf(ydoc)?.backgroundFocus).toBeUndefined();
  });
});
