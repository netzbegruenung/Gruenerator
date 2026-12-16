/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { SITE_CREATE_OPENING } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { SiteCreateScreen, YesNo } from './SiteCreateScreen';

import type { ComponentType, ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('@gruenerator/shared/hooks', () => ({
  useAuth: () => ({ user: { display_name: 'Anna Beispiel' } }),
}));

const mockAppend = jest.fn();
let mockRunning = false;
jest.mock('@assistant-ui/react-native', () => ({
  useAui: () => ({
    thread: () => ({ getState: () => ({ isRunning: mockRunning }), append: mockAppend }),
  }),
}));

// The runtime, the WebView and the thread are their own tests' business: here they only show
// what the screen hands them.
jest.mock('./SiteCreatorChatProvider', () => ({
  SITE_CREATOR_AGENT_ID: 'gruenerator-universal',
  SiteCreatorChatProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('./CreatePreviewWebView', () => ({ CreatePreviewWebView: () => null }));
jest.mock('../../chat/AssistantThread', () => {
  const { Text } = jest.requireActual<{ Text: ComponentType<{ children?: ReactNode }> }>(
    'react-native'
  );
  return {
    AssistantThread: ({ openingMessage }: { openingMessage?: string }) => (
      <Text>{openingMessage}</Text>
    ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('../../chat/ChatBackdrop', () => ({ ChatBackdrop: () => null }));
jest.mock('../../navigation/ScreenScaffold', () => ({
  ScreenScaffold: ({ children }: { children: ReactNode }) => children,
}));

const create = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ threads: { create } });

describe('SiteCreateScreen', () => {
  beforeEach(() => {
    mockAppend.mockClear();
    create.mockReset();
    mockRunning = false;
  });

  it('zeigt zuerst Starten, nach Tipp die erste Nachricht', async () => {
    create.mockResolvedValue({ status: 201, body: { id: 'thread-1' } });
    await render(<SiteCreateScreen />);
    expect(screen.getByText('Bauen wir deine Website, Anna.')).toBeTruthy();
    expect(screen.queryByText(SITE_CREATE_OPENING.text)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Starten' }));

    expect(await screen.findByText(SITE_CREATE_OPENING.text)).toBeTruthy();
    expect(create).toHaveBeenCalledWith({
      body: { agentId: 'gruenerator-universal', title: 'Neue Website', threadType: 'chat' },
    });
  });

  it('Ja während isRunning hängt nichts an', async () => {
    mockRunning = true;
    await render(<YesNo theme={{} as never} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ja' }));
    expect(mockAppend).not.toHaveBeenCalled();
  });

  it("Ja ohne Lauf hängt 'Ja' an", async () => {
    await render(<YesNo theme={{} as never} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ja' }));
    expect(mockAppend).toHaveBeenCalledWith('Ja');
  });
});
