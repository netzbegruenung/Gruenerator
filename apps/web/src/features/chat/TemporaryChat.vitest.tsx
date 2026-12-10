/**
 * „Temporärer Chat" im Web: der Knopf setzt das Entwurfs-Flag, das Banner
 * zeigt sich für den Entwurf und — nach einem Neuladen — für einen Thread,
 * den der Server als `temporary` gemeldet hat.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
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

vi.mock('@gruenerator/chat', () => ({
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

beforeEach(() => {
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
});
