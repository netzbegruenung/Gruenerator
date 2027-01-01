import {
  ImagePicker,
  useImagePickerStore,
  type ImageSource,
} from '@gruenerator/shared/media-library/ui';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ usePhoto: vi.fn() }));
// The picker imports its grids relatively, so the mocks name the files.
vi.mock('../../../../shared/src/api/index', () => ({
  getContractsClient: () => ({ unsplash: { usePhoto: api.usePhoto } }),
}));

const PHOTO = {
  filename: 'ada-AbCdEfGhIjK-unsplash.jpg',
  url: 'https://images.unsplash.com/photo-1?ixid=x',
  attribution: {
    photographer: 'Ada Lens',
    profileUrl: 'https://unsplash.com/@ada',
    photoUrl: 'https://unsplash.com/photos/AbCdEfGhIjK',
    downloadLocation: 'https://api.unsplash.com/photos/AbCdEfGhIjK/download?ixid=M3w1MDB8MHwx',
  },
};
vi.mock('../../../../shared/src/media-library/ui/MediaPickerGrid', () => ({
  MediaPickerGrid: (props: {
    onPick: (item: { mediaUrl?: string; shareToken: string; altText?: string }) => void;
    onUploaded: (result: { shareToken: string }) => void;
  }) => (
    <>
      <button type="button" onClick={() => props.onPick({ shareToken: 'tok123', altText: 'Baum' })}>
        Bild aus der Mediathek
      </button>
      <button type="button" onClick={() => props.onUploaded({ shareToken: 'up456' })}>
        Hochgeladen
      </button>
    </>
  ),
}));
vi.mock('../../../../shared/src/media-library/ui/UnsplashPickerGrid', () => ({
  UnsplashPickerGrid: (props: { onPick: (image: typeof PHOTO) => void }) => (
    <button type="button" onClick={() => props.onPick(PHOTO)}>
      Foto von Ada
    </button>
  ),
}));

const open = (sources: ImageSource[] = ['mediathek', 'unsplash']) => {
  const onPick = vi.fn();
  useImagePickerStore.getState().open({ sources, onPick });
  render(<ImagePicker />);
  return onPick;
};

afterEach(() => useImagePickerStore.getState().close());

describe('ImagePicker', () => {
  it('a library pick hands its URL over and closes', async () => {
    const onPick = open();
    await userEvent.click(screen.getByRole('button', { name: 'Bild aus der Mediathek' }));
    expect(onPick).toHaveBeenCalledWith({
      url: '/api/share/tok123/preview',
      credit: '',
      alt: 'Baum',
    });
    expect(useImagePickerStore.getState().request).toBeNull();
  });

  it('an upload from the picker is the pick', async () => {
    const onPick = open();
    await userEvent.click(screen.getByRole('button', { name: 'Hochgeladen' }));
    expect(onPick).toHaveBeenCalledWith({ url: '/api/share/up456/preview', credit: '', alt: '' });
  });

  it('takes an Unsplash photo over on the server and hands over the stored URL', async () => {
    api.usePhoto.mockResolvedValue({
      status: 200,
      body: {
        url: 'https://images.unsplash.com/photo-1?ixid=x',
        credit: { photographer: 'Ada Lens', profileUrl: 'https://unsplash.com/@ada' },
      },
    });
    const onPick = open();
    await userEvent.click(screen.getByRole('tab', { name: 'Unsplash' }));
    await userEvent.click(screen.getByRole('button', { name: 'Foto von Ada' }));
    await waitFor(() =>
      expect(onPick).toHaveBeenCalledWith({
        url: 'https://images.unsplash.com/photo-1?ixid=x',
        credit: 'Foto: Ada Lens / Unsplash',
        alt: '',
      })
    );
    expect(api.usePhoto).toHaveBeenCalledWith({ params: { photoId: 'AbCdEfGhIjK' } });
  });

  it('shows why an Unsplash photo could not be taken over and stays open', async () => {
    api.usePhoto.mockResolvedValue({
      status: 429,
      body: { error: 'x', message: 'Das Unsplash-Kontingent ist aufgebraucht.', retryAfter: 60 },
    });
    const onPick = open();
    await userEvent.click(screen.getByRole('tab', { name: 'Unsplash' }));
    await userEvent.click(screen.getByRole('button', { name: 'Foto von Ada' }));
    expect(await screen.findByText(/aufgebraucht/)).toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
    expect(useImagePickerStore.getState().request).not.toBeNull();
  });

  it('offers no Unsplash when the request names only the library', () => {
    open(['mediathek']);
    expect(screen.getByRole('button', { name: 'Bild aus der Mediathek' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Foto von Ada' })).toBeNull();
  });
});
