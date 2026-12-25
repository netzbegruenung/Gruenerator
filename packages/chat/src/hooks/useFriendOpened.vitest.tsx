import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFriendOpened } from './useFriendOpened';

import type { ReactNode } from 'react';

const list = vi.fn();
const opened = vi.fn();
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ friends: { list, opened } }),
  ApiError: class extends Error {},
}));

const friends = (unread: boolean, lastMessageAt: string) => ({
  status: 200,
  body: { friends: [{ id: 'assistenz', threadId: 't', unread, lastMessageAt }] },
});
/** Lässt laufende Abfragen und Effekte zu Ende kommen. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const mount = (visible: boolean) =>
  renderHook((props) => useFriendOpened('assistenz', props.visible), {
    wrapper,
    initialProps: { visible },
  });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  list.mockReset().mockResolvedValue(friends(true, '2027-01-07T06:00:00.000Z'));
  opened.mockReset().mockResolvedValue({ status: 200, body: { ok: true } });
});
afterEach(() => client.clear());

describe('useFriendOpened', () => {
  it('meldet Geöffnet erst, wenn der Tab sichtbar ist', async () => {
    const view = mount(false);
    await waitFor(() => expect(list).toHaveBeenCalled());
    await settle();
    expect(opened).not.toHaveBeenCalled();
    view.rerender({ visible: true });
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    expect(opened).toHaveBeenCalledWith({ params: { friendId: 'assistenz' } });
  });

  it('meldet je Ungelesen-Stand einmal und ein neues Briefing wieder', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const view = mount(true);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications'] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends'] });
    view.rerender({ visible: true });
    await settle();
    expect(opened).toHaveBeenCalledTimes(1);

    list.mockResolvedValue(friends(true, '2027-01-08T06:00:00.000Z'));
    await client.refetchQueries({ queryKey: ['friends'] });
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
  });

  it('meldet nichts, wenn nichts ungelesen ist', async () => {
    list.mockResolvedValue(friends(false, '2027-01-07T06:00:00.000Z'));
    mount(true);
    await waitFor(() => expect(list).toHaveBeenCalled());
    await settle();
    expect(opened).not.toHaveBeenCalled();
  });

  it('bleibt bei 404 und Netzfehler still und versucht es beim nächsten Sichtbarwerden', async () => {
    opened.mockRejectedValueOnce(new Error('offline'));
    opened.mockResolvedValueOnce({ status: 404, body: { message: 'Nicht gefunden.' } });
    const view = mount(true);
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    await settle();
    expect(opened).toHaveBeenCalledTimes(1);
    view.rerender({ visible: false });
    view.rerender({ visible: true });
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
  });
});
