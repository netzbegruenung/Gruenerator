import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SharepicPhone, StudioSection } from './StudioSection';

import { type User, useAuthStore } from '@/stores/authStore';
import { renderWithProviders } from '@/test-utils';

let intersect: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
const play = vi.fn();
const pause = vi.fn();

beforeEach(() => {
  intersect = null;
  play.mockReset();
  pause.mockReset();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = cb;
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const paused = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (
    this: HTMLMediaElement
  ) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement
  ) {
    play();
    paused.set(this, false);
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement
  ) {
    pause();
    paused.set(this, true);
    this.dispatchEvent(new Event('pause'));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null });
});

function setReduceMotion(on: boolean) {
  useAuthStore.setState({ user: { id: 'u1', reduce_motion: on } as User });
}

describe('SharepicPhone film (WCAG 2.2.2)', () => {
  it('does not play when the app setting „Animationen reduzieren" is on', () => {
    setReduceMotion(true);
    render(<SharepicPhone />);
    act(() => intersect?.([{ isIntersecting: true }]));
    expect(play).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('can be paused, and stays paused when it scrolls back into view', () => {
    setReduceMotion(false);
    render(<SharepicPhone />);
    act(() => intersect?.([{ isIntersecting: true }]));
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Film anhalten' }));
    expect(screen.getByRole('button', { name: 'Film abspielen' })).toBeInTheDocument();

    act(() => intersect?.([{ isIntersecting: false }]));
    act(() => intersect?.([{ isIntersecting: true }]));
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Film abspielen' }));
    expect(play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Film anhalten' })).toBeInTheDocument();
  });
});

describe('StudioSection', () => {
  it('places one Office card between Sharepics and the video editor and links to Workplace from the section header', () => {
    renderWithProviders(<StudioSection />);
    const section = within(screen.getByRole('region', { name: 'Gestalte grüne Inhalte' }));
    expect(
      section.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(['Sharepics im Chat', 'Dein Office', expect.stringContaining('Video-Editor')]);
    const workplaceLink = section.getByRole('link', { name: 'Zum Workplace' });
    expect(workplaceLink).toHaveAttribute('href', '/workplace');
    expect(
      section.getByRole('heading', { level: 2 }).closest('[data-slot="section-header"]')
    ).toContainElement(workplaceLink);
    expect(section.queryByRole('link', { name: 'Zum Studio' })).not.toBeInTheDocument();
  });
});
