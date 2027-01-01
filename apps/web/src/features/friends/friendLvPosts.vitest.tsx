import { type FriendLvPostsResponse } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FriendLvPostsCard } from './FriendLvPostsCard';

import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';
import { axe, renderWithProviders, screen } from '@/test-utils';

const posts: FriendLvPostsResponse = {
  status: 'ok',
  landesverband: 'Bayern',
  posts: [
    {
      id: '1',
      url: 'https://www.instagram.com/p/abc/',
      caption: 'Mehr Züge für die Fläche.',
      publishedAt: '2026-12-31T08:00:00Z',
      imagePath: '/lv-social/images/abc.webp',
      account: 'gruene_by',
    },
  ],
};

const render = (data: FriendLvPostsResponse) =>
  renderWithProviders(
    <FriendLvPostsCard
      state={{ id: 'lvposts', open: false, onToggle: () => {}, heading: 'h3' }}
      data={data}
      failed={false}
      onRetry={() => {}}
      locale="de"
    />
  );

describe('FriendLvPostsCard', () => {
  beforeEach(() => useSettingsDialogStore.setState({ openSettings: vi.fn() }));

  it('zeigt Text, Datum und Konto als Link zum Post', async () => {
    const { container } = render(posts);
    const link = screen.getByRole('link', { name: /Mehr Züge für die Fläche/ });
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/p/abc/');
    expect(link).toHaveTextContent('31. Dez.');
    expect(link).toHaveTextContent('@gruene_by');
    expect(container.querySelector('img')?.getAttribute('src')).toContain(
      '/lv-social/images/abc.webp'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('führt ohne Landesverband in die Friends-Einstellungen', () => {
    render({ status: 'unset', landesverband: null, posts: [] });
    screen.getByRole('button', { name: 'Landesverband wählen' }).click();
    expect(useSettingsDialogStore.getState().openSettings).toHaveBeenCalledWith('friends');
  });
});
