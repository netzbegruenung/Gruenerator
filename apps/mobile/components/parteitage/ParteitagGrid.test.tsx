/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SectionList, VirtualizedList, type VirtualizedListInstance } from 'react-native';

import { ParteitagGrid } from './ParteitagGrid';

import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
// The sheet's native modules (keyboard controller, gestures) are not what this tests.
jest.mock('../common/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: unknown }) =>
    visible ? children : null,
}));
jest.mock('../../services/apiMedia', () => ({
  apiMediaSource: (path: string) => ({ uri: `https://api.test${path}` }),
  useApiToken: () => 'token',
}));

function speech(id: string, firstName: string, lastName: string, extra: object = {}) {
  return {
    id,
    slug: `rede-${id}`,
    key: id,
    day: '2026-11-13',
    dayLabel: 'Freitag',
    listPlace: 13,
    seatType: 'frauenplatz',
    firstName,
    lastName,
    kv: 'KV Essen',
    area: 'kreisfreie_stadt',
    contested: false,
    elected: true,
    electedPlace: null,
    posterSmallUrl: null,
    previewUrl: null,
    resultPercent: 91.2,
    deliveredBy: null,
    topic: 'Klima',
    durationS: 125,
    wordCount: 300,
    analysis: {
      anrede: null,
      schluss: [],
      nennungen: {},
      signatur: '',
      wpm: null,
      woerter: 300,
      vorgetragen: false,
    },
    reelUrl: `/api/parteitage/media/${id}.mp4`,
    posterUrl: `/api/parteitage/media/${id}.jpg`,
    ...extra,
  };
}

const speeches = [
  speech('a', 'Anna', 'Aal'),
  speech('b', 'Julia', 'Eisentraut', { listPlace: 12, electedPlace: 14, kv: 'Lippe' }),
  speech('c', 'Silvia', 'Bolle-Olbrich', {
    day: '2026-11-15',
    dayLabel: 'Sonntag',
    listPlace: 49,
    elected: false,
    kv: 'Märkischer Kreis',
  }),
  speech('d', 'Lena', 'Lippmann', {
    day: '2026-11-15',
    dayLabel: 'Sonntag',
    listPlace: 60,
    kv: 'Lippe',
  }),
];

const detail = {
  id: 'c1',
  slug: 'ldk-2026',
  title: 'Landesdelegiertenkonferenz',
  shortTitle: 'LDK NRW',
  organizer: 'GRÜNE NRW',
  startsOn: '2026-11-13',
  endsOn: '2026-11-15',
  location: 'Essen',
  locked: false,
  speechCount: speeches.length,
  stats: {},
  sourceLinks: [],
  reportUrl: null,
  speeches,
};

const get = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const unlock = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ parteitage: { get, unlock } });

describe('ParteitagGrid', () => {
  let client: QueryClient;
  const onOpenSpeech = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    // gcTime Infinity schedules no timer; the mutation's default 5 min would keep jest alive.
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { gcTime: Infinity },
      },
    });
    get.mockReset();
    unlock.mockReset();
    onOpenSpeech.mockReset();
  });

  afterEach(() => client.clear());

  it('shows the people by day on their elected place, without percentages', async () => {
    get.mockResolvedValue({ status: 200, body: detail });
    await render(
      <ParteitagGrid slug="ldk-2026" onOpenSpeech={onOpenSpeech} onLeave={jest.fn()} />,
      { wrapper }
    );

    expect(await screen.findByRole('header', { name: 'Freitag' })).toBeTruthy();
    expect(screen.getByText('Plätze 13 bis 14, 2 Reden')).toBeTruthy();
    expect(screen.getByLabelText('Platz 14, Julia Eisentraut, Lippe')).toBeTruthy();
    expect(screen.getByLabelText('Silvia Bolle-Olbrich, Märkischer Kreis')).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();

    await fireEvent.press(screen.getByLabelText('Platz 14, Julia Eisentraut, Lippe'));
    expect(onOpenSpeech).toHaveBeenCalledWith('b');
  });

  it('filters by name or Kreisverband', async () => {
    get.mockResolvedValue({ status: 200, body: detail });
    await render(
      <ParteitagGrid slug="ldk-2026" onOpenSpeech={onOpenSpeech} onLeave={jest.fn()} />,
      { wrapper }
    );
    await screen.findByRole('header', { name: 'Freitag' });

    await fireEvent.changeText(screen.getByLabelText('Name oder Kreisverband suchen'), 'lippe');

    expect(screen.getByLabelText('Platz 14, Julia Eisentraut, Lippe')).toBeTruthy();
    expect(screen.getByLabelText('Platz 60, Lena Lippmann, Lippe')).toBeTruthy();
    expect(screen.queryByLabelText('Platz 13, Anna Aal, KV Essen')).toBeNull();
    expect(screen.queryByLabelText('Silvia Bolle-Olbrich, Märkischer Kreis')).toBeNull();
  });

  it('jumps to a day without filtering', async () => {
    // Resolve the index the way the list does: React Native decides what
    // `itemIndex` counts from, and RN 0.89 changed it.
    const targets: unknown[] = [];
    const scroll = jest
      .spyOn(VirtualizedList.prototype, 'scrollToIndex')
      .mockImplementation(function (this: VirtualizedListInstance, { index }) {
        targets.push(this.props.getItem(this.props.data, index));
      });
    get.mockResolvedValue({ status: 200, body: detail });
    await render(
      <ParteitagGrid slug="ldk-2026" onOpenSpeech={onOpenSpeech} onLeave={jest.fn()} />,
      { wrapper }
    );
    await screen.findByRole('header', { name: 'Freitag' });

    await fireEvent.press(screen.getByRole('button', { name: 'Sonntag' }));

    // The heading itself, not the first row below it.
    expect(targets).toEqual([expect.objectContaining({ title: 'Sonntag' })]);
    expect(screen.getByLabelText('Platz 13, Anna Aal, KV Essen')).toBeTruthy();
    scroll.mockRestore();
  });

  it('reaches a day that is not rendered yet', async () => {
    jest.useFakeTimers();
    // Like the real list: an unmeasured target is reported, not scrolled to.
    let measured = false;
    const scroll = jest
      .spyOn(SectionList.prototype, 'scrollToLocation')
      .mockImplementation(function (this: SectionList) {
        if (measured) return;
        measured = true;
        this.props.onScrollToIndexFailed?.({
          index: 4,
          averageItemLength: 250,
          highestMeasuredFrameIndex: 2,
        });
      });
    const scrollTo = jest.fn();
    const responder = jest
      .spyOn(SectionList.prototype, 'getScrollResponder')
      .mockReturnValue({ scrollTo } as never);
    get.mockResolvedValue({ status: 200, body: detail });
    await render(
      <ParteitagGrid slug="ldk-2026" onOpenSpeech={onOpenSpeech} onLeave={jest.fn()} />,
      { wrapper }
    );
    await screen.findByRole('header', { name: 'Freitag' });

    await fireEvent.press(screen.getByRole('button', { name: 'Sonntag' }));
    expect(scrollTo).toHaveBeenCalledWith({ y: 1000, animated: false });
    await act(() => jest.runOnlyPendingTimers());
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ sectionIndex: 1 }));
    scroll.mockRestore();
    responder.mockRestore();
    jest.useRealTimers();
  });

  it('asks for the password and keeps the sheet open on a wrong one', async () => {
    get.mockResolvedValue({ status: 403, body: { code: 'LOCKED' } });
    unlock.mockResolvedValue({ status: 403, body: { code: 'WRONG_PASSWORD' } });
    await render(
      <ParteitagGrid slug="ldk-2026" onOpenSpeech={onOpenSpeech} onLeave={jest.fn()} />,
      { wrapper }
    );

    const input = await screen.findByLabelText('Passwort');
    await fireEvent.changeText(input, 'falsch');
    await fireEvent.press(screen.getByRole('button', { name: 'Entsperren' }));

    expect(await screen.findByText('Das Passwort stimmt nicht.')).toBeTruthy();
    expect(screen.getByLabelText('Passwort')).toBeTruthy();
    await waitFor(() =>
      expect(unlock).toHaveBeenCalledWith({
        params: { slug: 'ldk-2026' },
        body: { password: 'falsch' },
      })
    );
  });
});
