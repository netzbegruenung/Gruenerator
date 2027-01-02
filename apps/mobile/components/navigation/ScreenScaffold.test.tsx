import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { View } from 'react-native';

import { ScreenScaffold } from './ScreenScaffold';

jest.mock('./SidebarMenuButton', () => ({ SidebarMenuButton: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

describe('ScreenScaffold', () => {
  it('shows the one control a screen passes, and nothing by default', async () => {
    const { rerender } = await render(
      <ScreenScaffold title="T">
        <View />
      </ScreenScaffold>
    );
    expect(screen.queryByTestId('control')).toBeNull();
    await rerender(
      <ScreenScaffold title="T" headerRight={<View testID="control" />}>
        <View />
      </ScreenScaffold>
    );
    expect(screen.getByTestId('control')).toBeTruthy();
  });
});
