/**
 * „Ab hier neuer Chat" in the action row: offered only on a surface that can
 * open a copy and under an answer the server has stored.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe } from '../../test-utils';

const h = vi.hoisted(() => ({ custom: {} as Record<string, unknown>, readOnly: false }));

vi.mock('@assistant-ui/react', () => ({
  useAuiState: (selector: (s: unknown) => unknown) =>
    selector({
      message: { id: 'live-1', role: 'assistant', metadata: { custom: h.custom } },
      thread: { messages: [], capabilities: { reload: true } },
    }),
  ActionBarPrimitive: { FeedbackPositive: () => null, FeedbackNegative: () => null },
}));
vi.mock('../../hooks/useMentionablesQuery', () => ({
  useConnectedProvidersQuery: () => ({ data: [] }),
}));
vi.mock('../../hooks/useMayReplaceTurn', () => ({ useMayReplaceTurn: () => true }));
vi.mock('../../hooks/useRegenerateMessage', () => ({ useRegenerateMessage: () => vi.fn() }));
vi.mock('../../context/ReadonlyModeContext', () => ({ useReadonlyMode: () => h.readOnly }));
vi.mock('./MessageBranchPicker', () => ({ MessageBranchPicker: () => null }));
vi.mock('./MessageTTSButton', () => ({ MessageTTSButton: () => null }));
vi.mock('./MessageTimestamp', () => ({ MessageTime: () => null }));

const { MessageActions } = await import('./MessageActions');
const { useChatConfigStore } = await import('../../stores/chatConfigStore');
const { ForkFromMessageProvider } = await import('../../context/ForkFromMessageContext');

const fork = vi.fn(async (_id: string) => undefined);
const inHost = (ui: ReactNode, value: typeof fork | null = fork) =>
  render(<ForkFromMessageProvider value={value}>{ui}</ForkFromMessageProvider>);
const button = () => screen.queryByRole('button', { name: 'Ab hier neuer Chat' });

beforeEach(() => {
  fork.mockClear();
  h.custom = { persistedMessageId: 'row-1' };
  h.readOnly = false;
});

describe('MessageActions — „Ab hier neuer Chat"', () => {
  it('hands the stored row id to the host, once per click', async () => {
    let done = () => {};
    fork.mockImplementationOnce(() => new Promise<undefined>((r) => (done = () => r(undefined))));
    const { container } = inHost(<MessageActions content="Fertig." />);
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(button()!);
    fireEvent.click(button()!);
    expect(fork).toHaveBeenCalledTimes(1);
    expect(fork).toHaveBeenCalledWith('row-1');
    expect(button()).toBeDisabled();
    done();
    await waitFor(() => expect(button()).toBeEnabled());
  });

  it('is not offered without a host that opens the copy', () => {
    inHost(<MessageActions content="Fertig." />, null);
    expect(button()).toBeNull();
  });

  it('is not offered under an answer without a stored row', () => {
    h.custom = {};
    inHost(<MessageActions content="Fertig." />);
    expect(button()).toBeNull();
  });

  it('is not offered in a read-only chat', () => {
    h.readOnly = true;
    inHost(<MessageActions content="Fertig." />);
    expect(button()).toBeNull();
  });
});

describe('MessageActions — Kopieren', () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  const onAnswerCopied = vi.fn();
  const copy = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Kopieren' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
  };

  beforeEach(() => {
    writeText.mockClear();
    onAnswerCopied.mockReset();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    useChatConfigStore.setState({ onAnswerCopied });
  });

  it('tells the host which stored answer was copied and with which recipes', async () => {
    const recipesUsed = [{ mention: 'instagram', title: 'Instagram' }];
    h.custom = { persistedMessageId: 'row-1', streamMetadata: { traceId: 't', recipesUsed } };
    inHost(<MessageActions content="Ein Post." />);
    await copy();
    await waitFor(() =>
      expect(onAnswerCopied).toHaveBeenCalledWith({ messageId: 'row-1', recipes: recipesUsed })
    );
  });

  it('copies without telling anyone when the answer has no stored row', async () => {
    h.custom = {};
    inHost(<MessageActions content="Ein Post." />);
    await copy();
    expect(onAnswerCopied).not.toHaveBeenCalled();
  });
});
