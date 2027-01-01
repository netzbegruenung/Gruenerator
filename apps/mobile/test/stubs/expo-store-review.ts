import { vi } from 'vitest';

/**
 * `expo-store-review` stand-in for the Node lane: the real module reaches the
 * native bridge while it is being imported.
 */
export const isAvailableAsync = vi.fn(() => Promise.resolve(true));
export const requestReview = vi.fn(() => Promise.resolve());
