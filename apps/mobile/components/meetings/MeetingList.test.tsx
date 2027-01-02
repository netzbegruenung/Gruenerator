/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type MeetingListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import { useMeetingUploads } from '../../stores/meetingUploadStore';

import { MeetingList } from './MeetingList';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: () => {},
}));
jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
// The real one loads the whole chat package.
jest.mock('../../services/documentPicker', () => ({ discardRecording: jest.fn() }));

const MEETING: MeetingListItem = {
  id: 'm1',
  slugSuffix: 'abcd23',
  title: 'Fraktionssitzung',
  preview: 'Tempo 30.',
  startedAt: '2026-12-22T18:00:00.000Z',
  durationSeconds: 5520,
  status: 'ready',
  errorStep: null,
  error: null,
  isOwner: true,
  recordingId: null,
  source: 'upload',
  step: null,
  isReviewed: true,
  hasAudio: true,
};

const list = jest.fn<(request: { query: { suche?: string } }) => Promise<unknown>>();
const retry = jest.fn<(request: unknown) => Promise<unknown>>();
const remove = jest.fn<(request: unknown) => Promise<unknown>>();

let term = '';
let isSection = false;
async function mount(...meetings: Partial<MeetingListItem>[]) {
  list.mockResolvedValue({
    status: 200,
    body: { meetings: meetings.map((over, i) => ({ ...MEETING, id: `m${i}`, ...over })) },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <MeetingList term={term} isSection={isSection} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useMeetingUploads.setState({ uploads: [] });
  term = '';
  isSection = false;
  retry.mockResolvedValue({ status: 202 });
  remove.mockResolvedValue({ status: 200 });
  (getContractsClient as jest.Mock).mockReturnValue({ meetings: { list, retry, remove } });
});

describe('MeetingList', () => {
  it('shows three in the tab, and the heading opens them all', async () => {
    const titles = ['Eins', 'Zwei', 'Drei', 'Vier'];
    isSection = true;
    await mount(...titles.map((title) => ({ title })));
    await screen.findByText('Drei');
    expect(screen.queryByText('Vier')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Aufnahmen, Testphase, alle anzeigen'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(focused)/meetings',
      params: { tab: 'Aufnahmen' },
    });
  });

  it('has nothing to open from an empty section', async () => {
    isSection = true;
    await mount();
    await screen.findByText(/Noch keine Meetings/);
    expect(screen.queryByLabelText('Aufnahmen, Testphase, alle anzeigen')).toBeNull();
  });

  it('opens a finished meeting in the web viewer', async () => {
    await mount({});
    await fireEvent.press(await screen.findByRole('button', { name: /Fraktionssitzung/ }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(focused)/web-page',
      params: { path: '/meetings/abcd23', title: 'Fraktionssitzung' },
    });
  });

  it('says what nobody has reviewed, only to the owner', async () => {
    await mount({ isReviewed: false }, { isReviewed: false, isOwner: false });
    expect(await screen.findAllByText(/Noch nicht geprüft/)).toHaveLength(1);
  });

  it('has nothing to open while a meeting is being created', async () => {
    await mount({ status: 'analyzing' });
    expect(await screen.findByText(/Wird erstellt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Fraktionssitzung/ })).toBeNull();
  });

  /** The buttons of the system dialog that was opened last. */
  const lastButtons = () =>
    (jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
  const pressInAlert = (text: string) => {
    lastButtons()
      .find((button) => button.text === text)
      ?.onPress?.();
  };
  const labels = () => lastButtons().map((button) => button.text);

  it('repeats a failed evaluation, and asks before it deletes one', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await mount({ status: 'failed', error: 'Kein Ton.', errorStep: 'analysis' });
    await fireEvent.press(await screen.findByRole('button', { name: /Fehlgeschlagen/ }));
    expect(alert).toHaveBeenLastCalledWith(
      'Fraktionssitzung',
      'Kein Ton.',
      expect.anything(),
      expect.anything()
    );
    pressInAlert('Nochmal versuchen');
    await waitFor(() => expect(retry).toHaveBeenCalledWith({ params: { id: 'm0' } }));

    pressInAlert('Löschen');
    expect(alert.mock.lastCall?.[0]).toBe('Meeting löschen?');
    expect(remove).not.toHaveBeenCalled();
    pressInAlert('Löschen');
    await waitFor(() => expect(remove).toHaveBeenCalledWith({ params: { id: 'm0' } }));
  });

  it('offers no repeat without the recording, and readers nothing at all', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const failed = { status: 'failed', errorStep: 'transcription', hasAudio: false } as const;
    await mount(failed, { ...failed, isOwner: false });
    expect(await screen.findAllByText(/Fehlgeschlagen/)).not.toHaveLength(0);
    const rows = screen.getAllByRole('button', { name: /Fraktionssitzung/ });
    expect(rows).toHaveLength(1);
    await fireEvent.press(rows[0]);
    expect(labels()).toEqual(['Löschen', 'Abbrechen']);
  });

  it('shows recordings on their way, and what to do about one that failed', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const file = { uri: 'file:///a.m4a', mimeType: 'audio/x-m4a', size: 1, lastModified: 0 };
    useMeetingUploads.setState({
      uploads: [
        { id: 'r1', file: { ...file, name: 'Montag.m4a' }, progress: 42, error: null },
        { id: 'r2', file: { ...file, name: 'Dienstag.m4a' }, progress: 0, error: 'Kein Netz.' },
      ],
    });
    await mount();
    expect(await screen.findByText(/Wird hochgeladen · 42/)).toBeTruthy();
    expect(screen.queryByText(/Noch keine Meetings/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /Dienstag/ }));
    expect(jest.mocked(Alert.alert).mock.lastCall?.[1]).toBe('Kein Netz.');
    expect(labels()).toEqual(['Nochmal versuchen', 'Entfernen', 'Abbrechen']);
  });

  it('shows the summary only for a search, which may have found it there', async () => {
    await mount({});
    expect(await screen.findByText('Fraktionssitzung')).toBeTruthy();
    expect(screen.queryByText('Tempo 30.')).toBeNull();
    await screen.unmount();
    term = 'Tempo';
    await mount({});
    expect(await screen.findByText('Tempo 30.')).toBeTruthy();
  });

  it('searches on the server and says when nothing is found', async () => {
    term = 'nichts';
    await mount();
    expect(await screen.findByText(/Kein Meeting gefunden/)).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith({ query: { suche: 'nichts' } });
  });

  it('does not look empty when it could not be loaded', async () => {
    await mount();
    list.mockResolvedValue({ status: 500, body: null });
    await screen.unmount();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await render(
      <QueryClientProvider client={client}>
        <MeetingList term="" />
      </QueryClientProvider>
    );
    expect(await screen.findByText(/konnten nicht geladen werden/)).toBeTruthy();
  });
});
