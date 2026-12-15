import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft, setSiteBlockField } from '@gruenerator/contracts/site-ydoc';
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { PhotoOrColorBackgroundField } from './PhotoOrColorBackgroundField';
import { bannerImage, contactImage } from './targets';

const picker = vi.hoisted(() => ({ openImagePicker: vi.fn() }));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaPicker: () => ({ openImagePicker: picker.openImagePicker }),
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false, progress: 0 }),
}));

const upload = vi.hoisted(() => ({
  props: null as null | {
    value: string;
    onChange: (url: string) => void;
    onUploadStateChange?: (uploading: boolean) => void;
  },
}));
vi.mock('../../components/editor/common/ImageUpload', () => ({
  ImageUpload: (props: {
    value: string;
    onChange: (url: string) => void;
    onUploadStateChange?: (uploading: boolean) => void;
  }) => {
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

/** The two photo-or-colour blocks with their image fields and draft fixtures. */
const CASES = [
  {
    type: 'contact',
    target: (id: string) => contactImage(id),
    plain: { id: 'b', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
    onPhoto: {
      id: 'b',
      type: 'contact',
      title: 'Kontakt',
      backgroundImageUrl: 'https://example.org/a.jpg',
      backgroundFocus: { x: 50, y: 50 },
    },
    urlKey: 'backgroundImageUrl',
    focusKey: 'backgroundFocus',
  },
  {
    type: 'heroImage',
    target: (id: string) => bannerImage(id),
    plain: { id: 'b', type: 'heroImage', imageUrl: '', title: '', subtitle: '' },
    onPhoto: {
      id: 'b',
      type: 'heroImage',
      imageUrl: 'https://example.org/a.jpg',
      imageFocus: { x: 50, y: 50 },
      title: '',
      subtitle: '',
    },
    urlKey: 'imageUrl',
    focusKey: 'imageFocus',
  },
] as const;

type Case = (typeof CASES)[number];

const blockOf = (ydoc: Parameters<typeof decodeSiteDraft>[0], id: string) =>
  blocksOf(decodeSiteDraft(ydoc)).find((block) => block.id === id);

const renderField = (c: Case, block: SiteBlock) =>
  renderWithDraft(
    <PhotoOrColorBackgroundField blockId="b" target={c.target('b')} placeholder="Bild" />,
    { blocks: [{ id: 'hero', type: 'hero' }, block] }
  );

describe.each(CASES)('PhotoOrColorBackgroundField ($type)', (c) => {
  it('derives the mode from the URL and shows the colour choices in Farbe mode', async () => {
    const { user, ydoc } = renderField(c, c.plain as SiteBlock);
    expect(screen.getByRole('radio', { name: 'Farbe' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Bild' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Creme' }));
    expect(blockOf(ydoc, 'b')).toMatchObject({ background: 'hell', [c.urlKey]: '' });
  });

  it('shows the image editor in Bild mode when a photo is set', () => {
    renderField(c, c.onPhoto as SiteBlock);
    expect(screen.getByRole('radio', { name: 'Bild' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Automatisch' })).toBeNull();
    expect(upload.props?.value).toBe('https://example.org/a.jpg');
  });

  it('opens the image picker directly when Bild is chosen with an empty URL; cancel changes nothing', async () => {
    const { user, ydoc } = renderField(c, c.plain as SiteBlock);
    await user.click(screen.getByRole('radio', { name: 'Bild' }));
    expect(picker.openImagePicker).toHaveBeenCalledTimes(1);
    const choose = picker.openImagePicker.mock.calls[0]![0] as (items: unknown[]) => void;
    choose([]);
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: '' });
    choose([{ mediaUrl: 'https://example.org/b.jpg', shareToken: 'tok' }]);
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: 'https://example.org/b.jpg' });
    expect((blockOf(ydoc, 'b') as Record<string, unknown>)[c.focusKey]).toBeUndefined();
  });

  it('asks before dropping a photo for a colour and clears image and focus together', async () => {
    const { user, ydoc } = renderField(c, c.onPhoto as SiteBlock);
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: 'https://example.org/a.jpg' });
    await user.click(screen.getByRole('radio', { name: 'Farbe' }));
    await user.click(await screen.findByRole('button', { name: 'Entfernen' }));
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: '' });
    expect((blockOf(ydoc, 'b') as Record<string, unknown>)[c.focusKey]).toBeUndefined();
    // Farbe mode now shows the colour choices; the last chosen colour or Automatisch applies.
    expect(screen.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
  });

  it('resets the old focus when the photo is replaced', () => {
    const { ydoc } = renderField(c, c.onPhoto as SiteBlock);
    upload.props!.onChange('https://example.org/new.jpg');
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: 'https://example.org/new.jpg' });
    expect((blockOf(ydoc, 'b') as Record<string, unknown>)[c.focusKey]).toBeUndefined();
  });

  it('locks the mode switch while an upload runs, so a late upload cannot race a switch to Farbe', () => {
    renderField(c, c.onPhoto as SiteBlock);
    expect(screen.getByRole('radio', { name: 'Farbe' })).toBeEnabled();
    act(() => upload.props!.onUploadStateChange?.(true));
    expect(screen.getByRole('radio', { name: 'Farbe' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Bild' })).toBeDisabled();
    act(() => upload.props!.onUploadStateChange?.(false));
    expect(screen.getByRole('radio', { name: 'Farbe' })).toBeEnabled();
  });

  it('applies an upload result when no removal happened since the upload started', () => {
    const { ydoc } = renderField(c, c.onPhoto as SiteBlock);
    act(() => upload.props!.onUploadStateChange?.(true));
    upload.props!.onChange('https://example.org/fresh.jpg');
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: 'https://example.org/fresh.jpg' });
  });

  it('drops a late upload result after the photo was removed through the other editing path', () => {
    const { ydoc } = renderField(c, c.onPhoto as SiteBlock);
    act(() => upload.props!.onUploadStateChange?.(true));
    // Removal via the shared target write — as the sidebar's BlockForm instance or the toolbar does.
    const actions = {
      setBlockField: (id: string, type: 'contact' | 'heroImage', patch: object) =>
        setSiteBlockField(ydoc, id, type, patch as never),
    };
    c.target('b').write(actions as never, decodeSiteDraft(ydoc), { url: '' });
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: '' });
    // The upload completes only now: the confirmed colour mode must survive.
    upload.props!.onChange('https://example.org/late.jpg');
    expect(blockOf(ydoc, 'b')).toMatchObject({ [c.urlKey]: '' });
  });
});
