import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { __resetSharepicRenderForTests, renderSharepic } from '../../services/sharepicRender';

import { SharepicRenderHost } from './SharepicRenderHost';

const mockMint = jest.fn(async (_path: string) => 'https://example.test/handoff');
jest.mock('../../services/webview/handoff', () => ({
  mintWebViewHandoff: (path: string) => mockMint(path),
}));
jest.mock('../../services/errorReporting', () => ({ reportFailure: jest.fn() }));
jest.mock('../../services/webOrigin', () => ({ WEB_ORIGIN: 'https://example.test' }));
jest.mock('../common/WebView', () => ({ WebView: () => null }));

describe('SharepicRenderHost', () => {
  let onChange: (state: AppStateStatus) => void;

  beforeEach(() => {
    mockMint.mockClear();
    __resetSharepicRenderForTests();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _event: string,
      listener: (state: AppStateStatus) => void
    ) => {
      onChange = listener;
      return { remove: () => undefined };
    }) as typeof AppState.addEventListener);
  });

  afterEach(() => {
    __resetSharepicRenderForTests();
    jest.restoreAllMocks();
  });

  it('mints a fresh handoff when the app returns before the page came up', async () => {
    await render(<SharepicRenderHost />);
    await act(async () => {
      void renderSharepic('a:v0', 'zitat', {});
    });
    expect(mockMint).toHaveBeenCalledTimes(1);

    await act(async () => onChange('background'));
    await act(async () => onChange('active'));
    expect(mockMint).toHaveBeenCalledTimes(2);
  });

  it('keeps a booting page when the app was only inactive', async () => {
    await render(<SharepicRenderHost />);
    await act(async () => {
      void renderSharepic('a:v0', 'zitat', {});
    });

    await act(async () => onChange('inactive'));
    await act(async () => onChange('active'));
    expect(mockMint).toHaveBeenCalledTimes(1);
  });
});
