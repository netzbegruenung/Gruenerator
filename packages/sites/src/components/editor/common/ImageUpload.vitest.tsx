import { useImagePickerStore } from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { ImageUpload } from './ImageUpload';

const upload = vi.fn();
let uploading = false;

vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaUpload: () => ({ upload, isUploading: uploading, progress: 42 }),
}));

describe('ImageUpload', () => {
  it('no interactive element contains another', () => {
    const { container } = render(<ImageUpload value="/a.png" onChange={vi.fn()} />);
    expect(container.querySelector('button button')).toBeNull();
    expect(container.querySelector('[role=button] button')).toBeNull();
    expect(container.querySelector('[role=button]')).toBeNull();
    expect(container.querySelector('[tabindex="0"]:not(button)')).toBeNull();
  });

  it('shows no actions until the picture is clicked', () => {
    render(<ImageUpload value="/a.png" onChange={vi.fn()} />);
    for (const name of ['Bild ändern…', 'Bild entfernen']) {
      expect(screen.queryByRole('menuitem', { name })).toBeNull();
    }
  });

  it('Entfernen clears the value', async () => {
    const onChange = vi.fn();
    render(<ImageUpload value="/a.png" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bild ändern' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Bild entfernen' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('picks the crop under „Position“, after Ändern and Entfernen', async () => {
    const onFocus = vi.fn();
    render(
      <ImageUpload
        value="/a.png"
        onChange={vi.fn()}
        focus={{ value: { x: 25, y: 75 }, onChange: onFocus }}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Bild ändern' }));
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Bild ändern…', 'PositionEigene Position', 'Bild entfernen']);
    await userEvent.click(screen.getByRole('menuitem', { name: /Position/ }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Unten rechts' }));
    expect(onFocus).toHaveBeenCalledWith({ x: 100, y: 100 });
  });

  it('offers no position without a crop to set', async () => {
    render(<ImageUpload value="/a.png" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bild ändern' }));
    expect(screen.queryByRole('menuitem', { name: /Position/ })).toBeNull();
  });

  it('an empty field opens the one image picker directly; the pick becomes the value', async () => {
    const onChange = vi.fn();
    render(<ImageUpload value="" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bild hinzufügen' }));
    expect(screen.queryByRole('menuitem')).toBeNull();
    const request = useImagePickerStore.getState().request;
    expect(request?.sources).toEqual(['mediathek', 'unsplash']);
    request?.onPick({ url: '/api/share/abcdef/preview', credit: '', alt: '' });
    expect(onChange).toHaveBeenCalledWith('/api/share/abcdef/preview');
    useImagePickerStore.getState().close();
  });

  it('Bild ändern opens the picker for a set picture', async () => {
    render(<ImageUpload value="/a.png" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bild ändern' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Bild ändern…' }));
    expect(useImagePickerStore.getState().request).not.toBeNull();
    useImagePickerStore.getState().close();
  });

  it('shows progress as a progressbar', () => {
    uploading = true;
    render(<ImageUpload value="" onChange={vi.fn()} />);
    uploading = false;
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
  });

  it('names the group by the field label and the picture by its action', async () => {
    const { container } = render(
      <>
        <span id="lbl">Hintergrundbild</span>
        <ImageUpload value="/a.png" onChange={vi.fn()} labelledBy="lbl" />
      </>
    );
    expect(screen.getByRole('group', { name: 'Hintergrundbild' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bild ändern' })).toHaveTextContent('Bild ändern');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no axe violations', async () => {
    const { container } = render(<ImageUpload value="/a.png" onChange={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
    const empty = render(<ImageUpload value="" onChange={vi.fn()} />);
    expect(await axe(empty.container)).toHaveNoViolations();
  });
});
