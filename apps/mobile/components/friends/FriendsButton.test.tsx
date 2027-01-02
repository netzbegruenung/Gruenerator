import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useRouter } from 'expo-router';

import { FriendsButton } from './FriendsButton';

interface Friend {
  id: string;
  proactive: boolean;
  unread: boolean;
}
let mockFriends: Friend[] | undefined;
jest.mock('@gruenerator/shared/hooks', () => ({ useFriends: () => ({ data: mockFriends }) }));

const push = jest.fn();
const both = (groala: Partial<Friend> = {}): Friend[] => [
  { id: 'social', proactive: true, unread: false },
  { id: 'assistenz', proactive: true, unread: false, ...groala },
];

beforeEach(() => {
  push.mockReset();
  (useRouter as jest.Mock).mockReturnValue({ push });
});

describe('FriendsButton', () => {
  it('leads to the Friends page', async () => {
    mockFriends = both();
    await render(<FriendsButton />);
    await fireEvent.press(screen.getByRole('button', { name: 'Friends öffnen' }));
    expect(push).toHaveBeenCalledWith('/(focused)/friends');
    expect(screen.queryByTestId('friends-dot')).toBeNull();
  });

  it('says that one of them wrote', async () => {
    mockFriends = both({ unread: true });
    await render(<FriendsButton />);
    expect(screen.getByRole('button', { name: 'Friends öffnen, neue Nachricht' })).toBeTruthy();
    expect(screen.getByTestId('friends-dot')).toBeTruthy();
  });

  it('is not there without friends', async () => {
    mockFriends = [];
    await render(<FriendsButton />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
