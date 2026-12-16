import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useSiteImagePickerStore } from './siteImagePicker';
import { SiteMediaPicker } from './SiteMediaPicker';

const api = vi.hoisted(() => ({ usePhoto: vi.fn() }));
vi.mock('@gruenerator/shared/api', () => ({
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
vi.mock('@gruenerator/shared/media-library/ui', () => ({
  MediaPickerGrid: (props: {
    onPick: (item: { mediaUrl?: string; shareToken: string }) => void;
    onUploaded: (result: { shareToken: string }) => void;
  }) => (
    <>
      <button type="button" onClick={() => props.onPick({ shareToken: 'tok123' })}>
        Bild aus der Mediathek
      </button>
      <button type="button" onClick={() => props.onUploaded({ shareToken: 'up456' })}>
        Hochgeladen
      </button>
    </>
  ),
  UnsplashPickerGrid: (props: { onPick: (image: typeof PHOTO) => void }) => (
    <button type="button" onClick={() => props.onPick(PHOTO)}>
      Foto von Ada
    </button>
  ),
}));

const open = () => {
  const onPick = vi.fn();
  useSiteImagePickerStore.getState().open(onPick);
  render(<SiteMediaPicker />);
  return onPick;
};

afterEach(() => useSiteImagePickerStore.getState().close());

describe('SiteMediaPicker', () => {
  it('a library pick hands its URL over and closes', async () => {
    const onPick = open();
    await userEvent.click(screen.getByRole('button', { name: 'Bild aus der Mediathek' }));
    expect(onPick).toHaveBeenCalledWith('/api/share/tok123/preview');
    expect(useSiteImagePickerStore.getState().onPick).toBeNull();
  });

  it('an upload from the picker is the pick', async () => {
    const onPick = open();
    await userEvent.click(screen.getByRole('button', { name: 'Hochgeladen' }));
    expect(onPick).toHaveBeenCalledWith('/api/share/up456/preview');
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
      expect(onPick).toHaveBeenCalledWith('https://images.unsplash.com/photo-1?ixid=x')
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
    expect(await screen.findByRole('alert')).toHaveTextContent('aufgebraucht');
    expect(onPick).not.toHaveBeenCalled();
    expect(useSiteImagePickerStore.getState().onPick).not.toBeNull();
  });
});
