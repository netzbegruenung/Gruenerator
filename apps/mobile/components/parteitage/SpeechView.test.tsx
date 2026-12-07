/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { File } from 'expo-file-system';

import { shareLocalFile } from '../../services/share';

import { EditMenu } from './EditMenu';
import { shareSpeechVideo } from './shareSpeech';
import { SpeechView } from './SpeechView';

import type React from 'react';
import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
// Like the real sheet, `onDismissed` fires only after it has closed.
jest.mock('../common/BottomSheet', () => {
  const { useEffect, useRef } = jest.requireActual<typeof React>('react');
  return {
    BottomSheet: ({
      visible,
      children,
      onDismissed,
    }: {
      visible: boolean;
      children: unknown;
      onDismissed?: () => void;
    }) => {
      const wasOpen = useRef(false);
      useEffect(() => {
        if (visible) wasOpen.current = true;
        else if (wasOpen.current) {
          wasOpen.current = false;
          onDismissed?.();
        }
      }, [visible, onDismissed]);
      return visible ? children : null;
    },
  };
});
jest.mock('../../services/apiMedia', () => ({
  apiMediaSource: (path: string) => ({ uri: `https://api.test${path}` }),
  useApiToken: () => 'token',
  useApiTokenState: () => ({ loaded: true, token: 'token' }),
}));
jest.mock('../../services/share', () => ({ shareLocalFile: jest.fn(async () => {}) }));
jest.mock('expo-file-system', () => ({
  File: Object.assign(jest.fn(), {
    downloadFileAsync: jest.fn(async () => ({ uri: 'file:///cache/rede.mp4' })),
  }),
  Paths: { cache: 'file:///cache' },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

type TimeListener = (e: { currentTime: number }) => void;
const mockPlayer = {
  currentTime: 0,
  timeUpdateEventInterval: 0,
  play: jest.fn(),
  listeners: [] as TimeListener[],
  addListener(event: string, fn: TimeListener) {
    if (event === 'timeUpdate') this.listeners.push(fn);
    return { remove: () => {} };
  },
};
const mockSources: unknown[] = [];
jest.mock('expo-video', () => ({
  useVideoPlayer: (source: unknown, setup?: (p: unknown) => void) => {
    mockSources.push(source);
    setup?.(mockPlayer);
    return mockPlayer;
  },
  VideoView: () => null,
}));

const w = (word: string, start: number, end = start + 0.4) => ({ word, start, end });

const detail = {
  id: 'rede-1',
  slug: 'rede-1',
  key: 'k',
  day: '2026-11-13',
  dayLabel: 'Freitag',
  listPlace: 14,
  seatType: 'offen',
  firstName: 'Julia',
  lastName: 'Eisentraut',
  kv: 'Lippe',
  area: 'kreis',
  contested: false,
  elected: true,
  electedPlace: null,
  deliveredBy: null,
  topic: 'Klima',
  durationS: 316,
  wordCount: 4,
  analysis: {
    anrede: null,
    schluss: [],
    nennungen: {},
    signatur: 'Wärme, Bahn',
    wpm: null,
    woerter: 4,
    vorgetragen: false,
  },
  reelUrl: '/api/parteitage/media/reel.mp4',
  posterUrl: '/api/parteitage/media/poster.jpg',
  posterSmallUrl: null,
  previewUrl: '/api/parteitage/media/preview.mp4',
  transcript: 'Liebe Freundinnen. Wir gewinnen.',
  words: [w('Liebe', 0), w('Freundinnen.', 0.5), w('Wir', 5), w('gewinnen.', 5.5)],
};

const getSpeech = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ parteitage: { getSpeech } });

describe('SpeechView', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    getSpeech.mockReset();
    mockPlayer.listeners = [];
    mockPlayer.currentTime = 0;
    mockPlayer.play.mockClear();
    mockSources.length = 0;
  });
  afterEach(() => client.clear());

  it('shows the facts without percentages and plays the preview reel', async () => {
    getSpeech.mockResolvedValue({
      status: 200,
      body: { ...detail, deliveredBy: 'Verena Verspohl' },
    });
    await render(<SpeechView speechId="rede-1" />, { wrapper });

    expect(await screen.findByText('Julia Eisentraut')).toBeTruthy();
    expect(screen.getByText('Platz 14, offener Platz')).toBeTruthy();
    expect(screen.getByText('Freitag')).toBeTruthy();
    expect(screen.getByText('5:16 Min.')).toBeTruthy();
    expect(screen.getByText('Vorgetragen von Verena Verspohl')).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(mockSources).toContainEqual({
      uri: 'https://api.test/api/parteitage/media/preview.mp4',
    });
    expect(mockPlayer.timeUpdateEventInterval).toBe(0.5);
  });

  it('seeks from the transcript and follows the video', async () => {
    getSpeech.mockResolvedValue({ status: 200, body: detail });
    await render(<SpeechView speechId="rede-1" />, { wrapper });

    expect(await screen.findByText('0:00')).toBeTruthy();
    await fireEvent.press(screen.getByText('0:05'));
    expect(mockPlayer.currentTime).toBe(5);
    expect(mockPlayer.play).toHaveBeenCalled();

    await act(() => mockPlayer.listeners.forEach((fn) => fn({ currentTime: 5.2 })));
    expect(screen.getByText('Wir gewinnen.').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true })
    );
    expect(screen.getByText('Liebe Freundinnen.').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: false })
    );
  });

  it('falls back to the plain transcript without word timings', async () => {
    getSpeech.mockResolvedValue({ status: 200, body: { ...detail, words: [] } });
    await render(<SpeechView speechId="rede-1" />, { wrapper });

    expect(await screen.findByText('Liebe Freundinnen. Wir gewinnen.')).toBeTruthy();
  });
});

describe('EditMenu', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('opens the editor where the video stands, or subtitles only', async () => {
    await render(<EditMenu speechId="rede 1" editorSupported currentTime={() => 12.34} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Bearbeiten' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Im Editor schneiden' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: expect.objectContaining({
        path: '/studio/videoeditor?parteitagRede=rede%201&ab=12.3',
      }),
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Bearbeiten' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Nur untertiteln' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: expect.objectContaining({ path: '/studio/video?parteitagRede=rede%201' }),
    });
  });

  it('navigates only once the sheet has closed', async () => {
    const sheetOpenAtPush: boolean[] = [];
    mockPush.mockImplementation(() => {
      sheetOpenAtPush.push(screen.queryByRole('button', { name: 'Nur untertiteln' }) !== null);
    });
    await render(<EditMenu speechId="r" editorSupported currentTime={() => 0} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Bearbeiten' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Nur untertiteln' }));
    expect(sheetOpenAtPush).toEqual([false]);
    mockPush.mockReset();
  });

  it('starts the editor at the beginning below one second', async () => {
    await render(<EditMenu speechId="r" editorSupported currentTime={() => 0.4} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Bearbeiten' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Im Editor schneiden' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: expect.objectContaining({ path: '/studio/videoeditor?parteitagRede=r' }),
    });
  });

  it('offers only subtitles where the editor cannot run', async () => {
    await render(<EditMenu speechId="r" editorSupported={false} currentTime={() => 0} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Bearbeiten' }));
    expect(screen.queryByRole('button', { name: 'Im Editor schneiden' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Nur untertiteln' })).toBeTruthy();
  });
});

describe('shareSpeechVideo', () => {
  it('shares the original reel, never the preview', async () => {
    await shareSpeechVideo(detail, 'token');
    const [url] = (File.downloadFileAsync as jest.Mock).mock.calls[0] as [string];
    expect(url).toBe('https://api.test/api/parteitage/media/reel.mp4');
    expect(shareLocalFile).toHaveBeenCalledWith(
      'file:///cache/rede.mp4',
      'video/mp4',
      'Rede teilen'
    );
  });
});
