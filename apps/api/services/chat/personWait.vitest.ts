import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPersonWait, startWorkTimer } from './personWait.js';

describe('personWait', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('counts overlapping waits once', () => {
    const wait = createPersonWait();
    const endA = wait.begin();
    vi.advanceTimersByTime(1_000);
    const endB = wait.begin();
    vi.advanceTimersByTime(1_000);
    endA();
    endA();
    vi.advanceTimersByTime(1_000);
    expect(wait.waitedMs()).toBe(3_000);
    endB();
    vi.advanceTimersByTime(5_000);
    expect(wait.waitedMs()).toBe(3_000);
  });

  it('stands still while a person is asked and then runs out its remaining time', () => {
    const wait = createPersonWait();
    const expired = vi.fn();
    startWorkTimer(30_000, wait, expired);
    vi.advanceTimersByTime(10_000);
    const end = wait.begin();
    vi.advanceTimersByTime(120_000);
    expect(expired).not.toHaveBeenCalled();
    end();
    vi.advanceTimersByTime(19_000);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(21_500);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('is a plain timer without a wait', () => {
    const expired = vi.fn();
    startWorkTimer(1_000, null, expired);
    const cleared = vi.fn();
    startWorkTimer(1_000, null, cleared).clear();
    vi.advanceTimersByTime(1_000);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(cleared).not.toHaveBeenCalled();
  });
});
