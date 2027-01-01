import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore, type ChatConfig } from '../stores/chatConfigStore';

import { GrueneratorChatProvider } from './GrueneratorChatProvider';

/** Stands in for assistant-ui's `__internal_Host`: a descendant subscribed to the store. */
function Subscriber() {
  const onUnauthorized = useChatConfigStore((s) => s.onUnauthorized);
  return <span data-fn={typeof onUnauthorized} />;
}

afterEach(() => {
  vi.restoreAllMocks();
  useChatConfigStore.getState().configure(undefined);
});

describe('GrueneratorChatProvider config sync (#6644)', () => {
  it('applies the config before the first child reads it', () => {
    const onUnauthorized = vi.fn();
    let seen: unknown = null;
    function Reader() {
      seen = useChatConfigStore((s) => s.onUnauthorized);
      return null;
    }
    render(
      <GrueneratorChatProvider config={{ onUnauthorized }}>
        <Reader />
      </GrueneratorChatProvider>
    );
    expect(seen).toBe(onUnauthorized);
  });

  it('updates a later config without setting state in a subscriber during render', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const first: ChatConfig = { onUnauthorized: vi.fn() };
    const second: ChatConfig = { onUnauthorized: vi.fn() };

    const { rerender } = render(
      <GrueneratorChatProvider config={first}>
        <Subscriber />
      </GrueneratorChatProvider>
    );
    rerender(
      <GrueneratorChatProvider config={second}>
        <Subscriber />
      </GrueneratorChatProvider>
    );

    expect(useChatConfigStore.getState().onUnauthorized).toBe(second.onUnauthorized);
    const renderUpdates = errors.mock.calls.filter((args) =>
      String(args[0]).includes('Cannot update a component')
    );
    expect(renderUpdates).toEqual([]);
  });
});
