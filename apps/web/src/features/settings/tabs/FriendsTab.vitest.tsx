import { GRUENERATOR_FRIENDS } from '@gruenerator/shared/avatar';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import FriendsTab from './FriendsTab';

import type * as UiModule from '@gruenerator/ui';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen } from '@/test-utils';

/**
 * Die Frage hier ist, WER zur Wahl steht: Im Einrichtungsschritt nur der
 * Dreier, im Bereich selbst die ganze Truppe. Der Rest des Bereichs (Profil,
 * Wolke, Speichern) ist gemockt — er entscheidet über diese Frage nichts mit.
 */

const updateAvatar = vi.fn<(id: number) => Promise<unknown>>().mockResolvedValue({});
let shareLinks: unknown[] = [];
let avatarRobotId: number | null = 1;

vi.mock('@/features/profile/hooks/useProfileData', () => ({
  QUERY_KEYS: { profile: (id: string) => ['profileData', id] },
  useProfile: () => ({ data: { avatar_robot_id: avatarRobotId } }),
}));

vi.mock('@gruenerator/wolke', () => ({
  useShareLinks: () => ({ data: shareLinks }),
  fetchShareLinks: vi.fn(),
  wolkeKeys: { shareLinks: () => ['wolke', 'shareLinks'] },
}));

vi.mock('@/features/profile/services/profileApiService', () => ({
  profileApiService: { updateAvatar: (id: number) => updateAvatar(id), getProfile: vi.fn() },
}));

vi.mock('@/stores/profileStore', () => ({
  useProfileStore: (selector: (s: { updateAvatarOptimistic: () => Promise<void> }) => unknown) =>
    selector({ updateAvatarOptimistic: () => Promise.resolve() }),
}));

vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof UiModule>()),
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  shareLinks = [];
  avatarRobotId = 1;
  updateAvatar.mockClear();
  useAuthStore.setState({ user: { id: 'u1' } as never });
});

describe('FriendsTab', () => {
  it('offers only the three starters in the setup step', () => {
    renderWithProviders(<FriendsTab starterOnly />);

    expect(screen.getAllByRole('button')).toHaveLength(3);
    for (const name of ['Feuri', 'Robosam', 'Schildi']) {
      expect(screen.getByRole('button', { name: `${name} auswählen` })).toBeInTheDocument();
    }
  });

  it('shows the chosen picture as one row until „Ändern" opens the cast', async () => {
    const { user } = renderWithProviders(<FriendsTab />);

    expect(screen.getByRole('img', { name: 'Aktuell: Feuri' }).tagName).toBe('IMG');
    const toggle = screen.getByRole('button', { name: 'Ändern' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /auswählen/ })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Fertig' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('button', { name: /auswählen|Freischalten/ })).toHaveLength(
      GRUENERATOR_FRIENDS.length
    );
  });

  it('marks the stored friend as the chosen one', async () => {
    avatarRobotId = 3;
    const { user } = renderWithProviders(<FriendsTab />);
    await user.click(screen.getByRole('button', { name: 'Ändern' }));

    const pressed = screen.getAllByRole('button', { pressed: true });
    expect(pressed).toHaveLength(1);
    expect(pressed[0]).toHaveAccessibleName('Schildi auswählen');
  });

  it('saves the clicked friend', async () => {
    const { user } = renderWithProviders(<FriendsTab />);
    await user.click(screen.getByRole('button', { name: 'Ändern' }));

    await user.click(screen.getByRole('button', { name: 'Robosam auswählen' }));
    expect(updateAvatar).toHaveBeenCalledWith(2);
  });

  it('keeps Wolki locked until the Wolke is connected', async () => {
    const { user } = renderWithProviders(<FriendsTab />);
    await user.click(screen.getByRole('button', { name: 'Ändern' }));

    expect(
      screen.getByRole('button', { name: /Wolki — verbinde deine Wolke zum Freischalten/ })
    ).toBeDisabled();
  });

  it('shows the Grünerator Friends only to instance admins', () => {
    renderWithProviders(<FriendsTab />);
    expect(screen.queryByRole('heading', { name: /Grünerator Friend/ })).not.toBeInTheDocument();
  });

  it('has no axe violations with the cast open', async () => {
    const { container, user } = renderWithProviders(<FriendsTab />);
    await user.click(screen.getByRole('button', { name: 'Ändern' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('FriendsTab: Mit der Friends-Community teilen', () => {
  const setConsent = vi.fn((_granted: boolean) => Promise.resolve(true));
  const toggle = () => screen.getByRole('switch', { name: 'Mit der Friends-Community teilen' });

  it.each([null, false, true])(
    'is on only with consent (%s) and passes the change on',
    async (c) => {
      setConsent.mockClear();
      useAuthStore.setState({
        user: { id: 'u1', friends_share_consent: c } as never,
        setFriendsShareConsent: setConsent,
      });
      const { user } = renderWithProviders(<FriendsTab />);
      expect(toggle()).toHaveAttribute('aria-checked', String(c === true));
      await user.click(toggle());
      expect(setConsent).toHaveBeenCalledWith(c !== true);
    }
  );
});
