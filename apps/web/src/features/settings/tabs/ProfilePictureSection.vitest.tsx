/**
 * Konto → Profilbild: the Friend by default, an own upload on request, and
 * back to the Friend. The picture always loads from the person's fixed URL.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';

import ProfilePictureSection from './ProfilePictureSection';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, userEvent, waitFor } from '@/test-utils';

const USER_ID = '11111111-1111-4111-8111-111111111111';
let avatarImage: string | null = null;
let deleted = 0;

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  avatarImage = null;
  deleted = 0;
  useAuthStore.setState({ user: { id: USER_ID } as never });
  server.use(
    http.get('http://localhost/api/auth/profile', () =>
      HttpResponse.json({
        success: true,
        user: { id: USER_ID, avatar_robot_id: 3, avatar_image: avatarImage },
      })
    ),
    http.post('http://localhost/api/users/me/avatar', () => {
      avatarImage = `${USER_ID}-1.webp`;
      return HttpResponse.json({ success: true, avatar_image: avatarImage });
    }),
    http.delete('http://localhost/api/users/me/avatar', () => {
      deleted++;
      avatarImage = null;
      return HttpResponse.json({ success: true });
    })
  );
});

describe('ProfilePictureSection', () => {
  it('uploads an own picture and switches back to the Friend', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<ProfilePictureSection />);

    const uploadButton = await screen.findByRole('button', { name: 'Eigenes Bild hochladen' });
    expect(screen.queryByRole('button', { name: 'Friend verwenden' })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    await user.click(uploadButton);
    await user.upload(input!, new File(['x'], 'bild.png', { type: 'image/png' }));

    expect(await screen.findByRole('button', { name: 'Bild ersetzen' })).toBeInTheDocument();
    const img = container.querySelector('img');
    if (img) expect(img.getAttribute('src')).toContain(`/api/users/${USER_ID}/avatar?v=`);

    await user.click(screen.getByRole('button', { name: 'Friend verwenden' }));
    await waitFor(() => expect(deleted).toBe(1));
    expect(
      await screen.findByRole('button', { name: 'Eigenes Bild hochladen' })
    ).toBeInTheDocument();
  });

  it('refuses files over 5 MB before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = renderWithProviders(<ProfilePictureSection />);
    await screen.findByRole('button', { name: 'Eigenes Bild hochladen' });
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'gross.png', { type: 'image/png' });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, big);
    expect(avatarImage).toBeNull();
    expect(screen.getByRole('button', { name: 'Eigenes Bild hochladen' })).toBeInTheDocument();
  });
});
