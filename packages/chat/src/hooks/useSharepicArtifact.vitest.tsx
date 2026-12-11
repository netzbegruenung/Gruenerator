/**
 * A quick edit of a variant that had been opened as a canvas lets go of that
 * canvas on the server. The message still carries the old `canvasId`; reading
 * it re-fetched the old canvas state and painted the sharepic as it was before
 * the edit — a size switch from the panel stayed 4:5 until the reload (#6220).
 */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';
import { useSharepicLiveStore } from '../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../stores/sharepicReviewStore';

import { useSharepicArtifact } from './useSharepicArtifact';

import type { SharepicVariant } from './useChatGraphStream';

const spec = { locale: 'de-DE', slides: [] };
const variant = {
  id: 'v1',
  canvasType: 'freeform',
  canvasId: 'canvas-1',
  initialProps: { creatorSpec: spec, attributions: [] },
} as unknown as SharepicVariant;

afterEach(() => {
  useChatConfigStore.setState({ renderSharepic: undefined, fetchSharepicState: undefined });
  useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
  useSharepicReviewStore.setState({ reviewed: {}, checking: {} });
});

describe('useSharepicArtifact after a quick edit let go of the canvas', () => {
  it('renders the edited props and does not fetch the old canvas again', async () => {
    const renderSharepic = vi.fn().mockResolvedValue('data:image/png;base64,new');
    const fetchSharepicState = vi.fn().mockResolvedValue(null);
    useChatConfigStore.setState({ renderSharepic, fetchSharepicState });
    const edited = {
      creatorSpec: { ...spec, format: 'profile-square' },
      attributions: [],
      editorChangesDropped: true,
    };
    useSharepicReviewStore.setState({ reviewed: { v1: edited }, checking: {} });

    const { result } = renderHook(() => useSharepicArtifact(variant));

    await waitFor(() => expect(result.current.imageBase64).toBe('data:image/png;base64,new'));
    expect(result.current.canvasId).toBeNull();
    expect(fetchSharepicState).not.toHaveBeenCalled();
    expect(renderSharepic).toHaveBeenCalledWith('freeform', edited, { quality: 'preview' });
  });

  it('still rehydrates a canvas-bound variant that was not edited', async () => {
    const fetchSharepicState = vi.fn().mockResolvedValue(null);
    useChatConfigStore.setState({
      renderSharepic: vi.fn().mockResolvedValue('data:image/png;base64,x'),
      fetchSharepicState,
    });
    renderHook(() => useSharepicArtifact(variant));
    await waitFor(() => expect(fetchSharepicState).toHaveBeenCalledWith('canvas-1'));
  });
});
