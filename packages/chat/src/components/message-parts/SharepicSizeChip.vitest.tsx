import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyError } from '../../lib/notify';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../../stores/sharepicReviewStore';

import { SharepicSizeChip } from './SharepicSizeChip';

import type { SharepicVariant } from '../../hooks/useChatGraphStream';

vi.mock('../../lib/notify', () => ({ notifyError: vi.fn() }));

let threadRunning = false;
vi.mock('@assistant-ui/react', () => ({
  useAuiState: (select: (s: { thread: { isRunning: boolean } }) => unknown) =>
    select({ thread: { isRunning: threadRunning } }),
}));

const quickEdit = vi.fn();

const slide = {
  background: { kind: 'farbe', color: 'tanne' },
  position: 'mitte',
  align: 'links',
  logo: false,
  items: [{ type: 'headline', lines: ['Frohen Advent'] }],
};
const specIn = (format?: string) => ({
  locale: 'de-DE',
  ...(format ? { format } : {}),
  slides: [slide, slide],
});
const variantWith = (spec: Record<string, unknown>, extra: Partial<SharepicVariant> = {}) =>
  ({
    id: 'v1',
    type: 'freeform',
    initialProps: { creatorSpec: spec, attributions: [null, null] },
    ...extra,
  }) as unknown as SharepicVariant;

describe('SharepicSizeChip', () => {
  beforeEach(() => {
    vi.mocked(notifyError).mockReset();
    threadRunning = false;
    quickEdit.mockReset().mockResolvedValue({
      ok: true,
      result: { creatorSpec: specIn('story-portrait'), attributions: [null, null] },
    });
    useChatConfigStore.setState({ quickEditCreatorSharepic: quickEdit });
    useAgentStore.setState({ currentThreadId: 't1' });
    useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
    useSharepicReviewStore.setState({ reviewed: {}, checking: {} });
  });

  it('turns a post into a story in place, without a model turn', async () => {
    render(<SharepicSizeChip variant={variantWith(specIn())} />);

    fireEvent.click(screen.getByRole('button', { name: 'Als Story (9:16)' }));

    await waitFor(() => expect(useSharepicReviewStore.getState().reviewed.v1).toBeDefined());
    expect(quickEdit).toHaveBeenCalledWith('t1', 'v1', { size: '9:16' });
    expect(useSharepicReviewStore.getState().reviewed.v1?.creatorSpec).toEqual(
      specIn('story-portrait')
    );
  });

  it('offers the post again once it is a story', () => {
    useSharepicReviewStore.setState({
      reviewed: { v1: { creatorSpec: specIn('story-portrait'), attributions: [null, null] } },
    });
    render(<SharepicSizeChip variant={variantWith(specIn())} />);
    expect(screen.getByRole('button', { name: 'Als Beitrag (4:5)' })).toBeInTheDocument();
  });

  it('says why when the server refuses', async () => {
    quickEdit.mockResolvedValue({ ok: false, error: 'Nicht gefunden.' });
    render(<SharepicSizeChip variant={variantWith(specIn())} />);

    fireEvent.click(screen.getByRole('button', { name: 'Als Story (9:16)' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalledWith('Nicht gefunden.'));
    expect(useSharepicReviewStore.getState().reviewed.v1).toBeUndefined();
  });

  it('resizes the canvas the chat minted too, and waits for the turn to end', () => {
    useSharepicLiveStore.setState({
      entries: { v1: { canvasId: 'c1', canvasType: 'freeform', version: 1, state: null } },
    });
    threadRunning = true;
    const { unmount } = render(
      <SharepicSizeChip variant={variantWith(specIn(), { canvasId: 'c1' })} />
    );
    expect(screen.queryByRole('button')).toBeNull();
    unmount();

    threadRunning = false;
    render(<SharepicSizeChip variant={variantWith(specIn(), { canvasId: 'c1' })} />);
    expect(screen.getByRole('button', { name: 'Als Story (9:16)' })).toBeInTheDocument();
  });

  it('stays away from template sharepics and threadless chats', () => {
    const { unmount } = render(
      <SharepicSizeChip variant={{ id: 'v2', type: 'dreizeilen' } as unknown as SharepicVariant} />
    );
    expect(screen.queryByRole('button')).toBeNull();
    unmount();

    useAgentStore.setState({ currentThreadId: null });
    render(<SharepicSizeChip variant={variantWith(specIn())} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
