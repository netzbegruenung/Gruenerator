/**
 * „Temporärer Chat" im Web: der Knopf setzt das Entwurfs-Flag, das Banner
 * zeigt sich für den Entwurf und — nach einem Neuladen — für einen Thread,
 * den der Server als `temporary` gemeldet hat.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';

const temporaryThreads = new Set<string>();
const listeners = new Set<() => void>();

const useAgentStore = create<{
  currentThreadId: string | null;
  temporaryDraft: boolean;
  setTemporaryDraft: (v: boolean) => void;
}>((set) => ({
  currentThreadId: null,
  temporaryDraft: false,
  setTemporaryDraft: (v) => set({ temporaryDraft: v }),
}));

const markThreadKept = vi.fn((id: string) => {
  temporaryThreads.delete(id);
  listeners.forEach((l) => l());
});
const requestThreadListReload = vi.fn();
const keep = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('sonner', () => ({ toast }));
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({ threads: { keep } }),
}));
vi.mock('@gruenerator/chat', () => ({
  markThreadKept,
  requestThreadListReload,
  useAgentStore,
  composerActiveChipClass: () => 'chip-active',
  composerActiveChipIconClass: 'chip-icon',
  isThreadTemporary: (id: string) => temporaryThreads.has(id),
  subscribeThreadTags: (cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
}));

const { TEMPORARY_CHAT_BANNER_TEXT, TemporaryChatBanner, TemporaryChatToggle } =
  await import('./TemporaryChat');

const render = (ui: ReactNode) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  temporaryThreads.clear();
  useAgentStore.setState({ currentThreadId: null, temporaryDraft: false });
});

describe('TemporaryChat', () => {
  it('uses the exact banner text', () => {
    expect(TEMPORARY_CHAT_BANNER_TEXT).toBe(
      'Temporärer Chat · nicht im Verlauf, ohne Gedächtnis, wird nach 24 Stunden gelöscht'
    );
  });

  it('toggles the draft flag and shows the banner for the draft', () => {
    render(
      <>
        <TemporaryChatBanner />
        <TemporaryChatToggle />
      </>
    );
    expect(screen.queryByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeNull();

    const button = screen.getByRole('button', { name: 'Temporärer Chat' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);

    expect(useAgentStore.getState().temporaryDraft).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeTruthy();
  });

  it('shows the banner for a thread the server marked temporary (reload)', () => {
    useAgentStore.setState({ currentThreadId: 't1' });
    render(<TemporaryChatBanner />);
    expect(screen.queryByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeNull();

    act(() => {
      temporaryThreads.add('t1');
      listeners.forEach((l) => l());
    });

    expect(screen.getByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeTruthy();
  });

  it('shows nothing for a regular thread', () => {
    useAgentStore.setState({ currentThreadId: 't2' });
    render(<TemporaryChatBanner />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  describe('„Chat behalten"', () => {
    const openTemporary = () => {
      temporaryThreads.add('t1');
      useAgentStore.setState({ currentThreadId: 't1' });
      render(<TemporaryChatBanner />);
    };

    it('is not offered before the chat exists on the server', () => {
      useAgentStore.setState({ temporaryDraft: true });
      render(<TemporaryChatBanner />);
      expect(screen.getByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Chat behalten' })).toBeNull();
    });

    it('keeps the chat: the banner goes, the list reloads', async () => {
      keep.mockResolvedValue({ status: 200, body: { threadId: 't1', title: 'Radwege' } });
      openTemporary();
      fireEvent.click(screen.getByRole('button', { name: 'Chat behalten' }));

      await waitFor(() => expect(screen.queryByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeNull());
      expect(keep).toHaveBeenCalledWith({ params: { threadId: 't1' } });
      expect(requestThreadListReload).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalled();
    });

    it.each([
      [404, 'Dieser temporäre Chat wurde bereits gelöscht.'],
      [500, 'Der Chat konnte nicht behalten werden. Bitte versuche es erneut.'],
    ])('says what happened on %i and leaves the banner', async (status, message) => {
      keep.mockResolvedValue({ status, body: { error: 'x' } });
      openTemporary();
      fireEvent.click(screen.getByRole('button', { name: 'Chat behalten' }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
      expect(markThreadKept).not.toHaveBeenCalled();
      expect(screen.getByText(TEMPORARY_CHAT_BANNER_TEXT)).toBeTruthy();
    });
  });
});
