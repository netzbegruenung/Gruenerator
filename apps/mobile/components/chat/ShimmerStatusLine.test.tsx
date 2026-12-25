import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { lightTheme } from '../../theme';

import { ShimmerStatusLine } from './ShimmerStatusLine';

import type * as ReactNative from 'react-native';

const mockCustom: { agentId?: string } = {};

jest.mock('@assistant-ui/react-native', () => ({
  useAuiState: (selector: (s: unknown) => unknown) =>
    selector({ message: { metadata: { custom: mockCustom } } }),
}));
jest.mock('./FriendLoadingIcon', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return { FriendLoadingIcon: ({ friendId }: { friendId: string }) => <Text>{friendId}</Text> };
});
jest.mock('./GrueneratorLoadingIcon', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return { GrueneratorLoadingIcon: () => <Text>cog</Text> };
});

describe('ShimmerStatusLine', () => {
  it("waits with the friend's animal in a friend's chat", async () => {
    mockCustom.agentId = 'gruenerator-friend-social';
    await render(<ShimmerStatusLine label="Sucht" theme={lightTheme} />);
    expect(screen.getByText('social')).toBeTruthy();
    expect(screen.queryByText('cog')).toBeNull();
  });

  it('keeps the cog everywhere else', async () => {
    delete mockCustom.agentId;
    await render(<ShimmerStatusLine label="Sucht" theme={lightTheme} />);
    expect(screen.getByText('cog')).toBeTruthy();
  });
});
