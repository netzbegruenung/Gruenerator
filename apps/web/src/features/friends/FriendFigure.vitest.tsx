import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FriendFigure } from './FriendFigure';

import { useAuthStore } from '@/stores/authStore';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  useAuthStore.setState({ user: null });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const shown = (root: HTMLElement) =>
  root.querySelector<HTMLImageElement>('img[data-shown="true"]')?.src ?? '';

describe('FriendFigure', () => {
  it('lädt zuerst nur die gezeigte Pose, die übrigen danach', () => {
    const { container } = render(<FriendFigure friendId="social" pose="ruhe" />);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(2_500));
    expect(container.querySelectorAll('img')).toHaveLength(8);
    expect(shown(container)).toContain('soli-ruhe');
  });

  it('ist Schmuck: ohne Namen und nicht bedienbar', () => {
    const { container } = render(<FriendFigure friendId="assistenz" pose="schlaeft" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('button')).toBeNull();
  });

  it('blinzelt nur in Ruhe', () => {
    const { container, rerender } = render(<FriendFigure friendId="assistenz" pose="ruhe" />);
    act(() => void vi.advanceTimersByTime(8_050));
    expect(shown(container)).toContain('groala-blinzelt');
    act(() => void vi.advanceTimersByTime(140));
    expect(shown(container)).toContain('groala-ruhe');
    rerender(<FriendFigure friendId="assistenz" pose="winkt" />);
    act(() => void vi.advanceTimersByTime(8_050));
    expect(shown(container)).toContain('groala-winkt');
  });

  it('blinzelt nicht, wenn die Person „Animationen reduzieren“ eingeschaltet hat', () => {
    useAuthStore.setState({ user: { id: 'u1', reduce_motion: true } as never });
    const { container } = render(<FriendFigure friendId="assistenz" pose="ruhe" />);
    act(() => void vi.advanceTimersByTime(8_050));
    expect(shown(container)).toContain('groala-ruhe');
  });
});
