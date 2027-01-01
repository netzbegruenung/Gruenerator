import { getRobotAvatarUrl } from '@gruenerator/shared/avatar';
import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, fireEvent } from '@testing-library/react-native';

import { imageSources } from '../../test/hostElements';

import { ProfileAvatar } from './ProfileAvatar';

const mockUser = {
  id: 'self',
  avatar_image: 'photo 1.webp' as string | null,
  avatar_robot_id: '3',
};
jest.mock('@gruenerator/shared/stores', () => ({
  useAuthStore: (select: (state: { user: typeof mockUser }) => unknown) =>
    select({ user: mockUser }),
}));
jest.mock('../../services/chatApiUrl', () => ({
  resolveChatUrl: (path: string) => 'https://example.org/api' + path,
}));

const image = () => screen.getByLabelText('Profilbild von Kim Muster');
describe('ProfileAvatar', () => {
  it('versions uploads and switches directly to the friend after removal', async () => {
    mockUser.avatar_image = 'photo 1.webp';
    const avatar = <ProfileAvatar userId="self" displayName="Kim Muster" />;
    const view = await render(avatar);
    expect(imageSources()[0]).toEqual({
      uri: 'https://example.org/api/users/self/avatar?v=photo%201.webp',
    });
    mockUser.avatar_image = null;
    await view.rerender(<ProfileAvatar userId="self" displayName="Kim Muster" />);
    expect(imageSources()[0]).toEqual({ uri: getRobotAvatarUrl(3) });
  });
  it('falls back from photo to friend to initials without retrying in a loop', async () => {
    mockUser.avatar_image = 'new.webp';
    await render(<ProfileAvatar userId="self" displayName="Kim Muster" />);
    await fireEvent(image(), 'error', { nativeEvent: { error: 'Offline' } });
    expect(imageSources()[0]).toEqual({ uri: getRobotAvatarUrl(3) });
    await fireEvent(image(), 'error', { nativeEvent: { error: 'Offline' } });
    expect(screen.getByText('KM')).toBeTruthy();
  });
  it('uses the public endpoint for others and clears stale failures on recycled rows', async () => {
    const view = await render(<ProfileAvatar userId="a/b" displayName="Kim Muster" />);
    expect(imageSources()[0]).toEqual({ uri: 'https://example.org/api/users/a%2Fb/avatar' });
    await fireEvent(image(), 'error', { nativeEvent: { error: 'Offline' } });
    expect(screen.getByText('KM')).toBeTruthy();
    await view.rerender(<ProfileAvatar userId="other" displayName="Kim Muster" />);
    expect(imageSources()[0]).toEqual({ uri: 'https://example.org/api/users/other/avatar' });
    await view.rerender(<ProfileAvatar displayName="Kim Muster" />);
    expect(screen.getByText('KM')).toBeTruthy();
  });
});
