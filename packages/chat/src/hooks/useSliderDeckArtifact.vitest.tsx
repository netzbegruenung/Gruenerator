/**
 * A creator carousel arrives unminted: the deck card has no canvasId, so
 * "Im Editor öffnen" only works when the handler can mint — which needs the
 * thread the deck belongs to.
 */
import { act, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SliderDeckCard } from '../components/message-parts/SliderDeckCard';
import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';
import { useSharepicLiveStore } from '../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../stores/sharepicReviewStore';
import { axe } from '../test-utils';

import { useSliderDeckArtifact } from './useSliderDeckArtifact';

import type { SharepicVariant } from './useChatGraphStream';

const props = { creatorSpec: { locale: 'de-DE', slides: [] }, attributions: [null, null] };
const deck = {
  id: 'deck-1',
  canvasType: 'freeform',
  initialProps: props,
  pages: [
    { ...props, slide: 0 },
    { ...props, slide: 1 },
  ],
} as unknown as SharepicVariant;

afterEach(() => {
  useChatConfigStore.setState({ onEditSharepic: undefined, renderSharepic: undefined });
  useAgentStore.setState({ currentThreadId: null });
  useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
});

describe('useSliderDeckArtifact.openInStudio', () => {
  it('hands the current thread to the editor handler so an unminted deck can mint', () => {
    const onEditSharepic = vi.fn();
    useChatConfigStore.setState({ onEditSharepic });
    useAgentStore.setState({ currentThreadId: 'thread-7' });

    const { result } = renderHook(() => useSliderDeckArtifact(deck));
    result.current.openInStudio();

    expect(onEditSharepic).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deck-1', initialProps: props }),
      { threadId: 'thread-7' }
    );
    expect(onEditSharepic.mock.calls[0]?.[0]).not.toHaveProperty('canvasId');
  });
});

describe('carousel preview descriptions', () => {
  it('exposes slide content on the image and editor button after paging', async () => {
    useChatConfigStore.setState({
      renderSharepic: vi.fn().mockResolvedValue('data:image/png;base64,preview'),
    });
    const { container } = render(
      <SliderDeckCard
        variant={{
          ...deck,
          pages: [
            { additionalTexts: [{ text: 'Sichere Radwege' }] },
            { additionalTexts: [{ text: 'Für alle' }] },
          ],
        }}
      />
    );
    expect(
      await screen.findByRole('img', { name: 'Karussell-Folie 1 von 2: Sichere Radwege' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Karussell-Folie 1 von 2: Sichere Radwege. Im Studio öffnen',
      })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Folie' }));
    expect(
      await screen.findByRole('img', { name: 'Karussell-Folie 2 von 2: Für alle' })
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('keeps the bloom until the first slide is rendered', () => {
    useChatConfigStore.setState({
      renderSharepic: vi.fn().mockReturnValue(new Promise<string>(() => {})),
    });
    render(<SliderDeckCard variant={deck} bloomAnchor="a1" />);
    expect(screen.getByRole('status', { name: 'Sharepic entsteht' })).toBeInTheDocument();
  });

  it('pairs alt text with each completed render and follows live editor state', async () => {
    const pages = [
      { additionalTexts: [{ text: '==Sichere Radwege==' }] },
      { additionalTexts: [{ text: 'Mehr Platz für alle' }] },
    ];
    const render = vi.fn().mockResolvedValue('data:image/png;base64,first');
    useChatConfigStore.setState({ renderSharepic: render });
    const { result } = renderHook(() => useSliderDeckArtifact({ ...deck, pages }));
    await waitFor(() =>
      expect(result.current.imageAltText).toBe('Karussell-Folie 1 von 2: Sichere Radwege')
    );

    let finish: (value: string) => void = () => {};
    render.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    act(() => result.current.selectSlide(1));
    // The previous image stays visible while rendering, so its description stays too.
    expect(result.current.imageAltText).toBe('Karussell-Folie 1 von 2: Sichere Radwege');
    await act(async () => {
      finish('data:image/png;base64,second');
    });
    expect(result.current.imageAltText).toBe('Karussell-Folie 2 von 2: Mehr Platz für alle');

    act(() =>
      useSharepicLiveStore.getState().upsertEntry(deck.id, {
        canvasId: 'canvas-1',
        canvasType: 'freeform',
        version: 2,
        state: null,
        pages: [pages[0]!, { additionalTexts: [{ text: 'Im Editor geändert' }] }],
      })
    );
    await waitFor(() =>
      expect(result.current.imageAltText).toBe('Karussell-Folie 2 von 2: Im Editor geändert')
    );
  });
});

describe('useSliderDeckArtifact thumbnails', () => {
  const sixPages = Array.from({ length: 6 }, (_, i) => ({ slide: i }));
  const sixDeck = { ...deck, pages: sixPages } as unknown as SharepicVariant;

  function setup() {
    const pending: Array<{
      index: number;
      page: Record<string, unknown>;
      resolve: (v: string) => void;
    }> = [];
    const control = { auto: true };
    const render = vi.fn((_type: string, page: Record<string, unknown>) => {
      const index = page.slide as number;
      if (control.auto) return Promise.resolve(`data:image/png;base64,new-${index}`);
      return new Promise<string>((resolve) => pending.push({ index, page, resolve }));
    });
    useChatConfigStore.setState({ renderSharepic: render as never });
    return { render, pending, control };
  }

  it('renders at most 3 thumbnails at once and exposes the results', async () => {
    const { render, pending, control } = setup();
    const { result } = renderHook(() => useSliderDeckArtifact(sixDeck));
    await waitFor(() => expect(result.current.imageBase64).not.toBeNull());
    control.auto = false;
    render.mockClear();

    act(() => result.current.requestThumbnails());
    await act(async () => {});
    expect(render).toHaveBeenCalledTimes(3);

    for (let i = 0; i < 6; i++) {
      await act(async () => {
        while (pending.length > 0) pending.shift()!.resolve('data:image/png;base64,t');
        await Promise.resolve();
      });
    }
    await waitFor(() => expect(result.current.slideThumbnail(4)).toBe('data:image/png;base64,t'));
  });

  it('clears thumbnails when the pages change', async () => {
    const { pending, control } = setup();
    const { result } = renderHook(() => useSliderDeckArtifact(sixDeck));
    await waitFor(() => expect(result.current.imageBase64).not.toBeNull());
    control.auto = false;
    act(() => result.current.requestThumbnails());
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        while (pending.length > 0) pending.shift()!.resolve('data:image/png;base64,t');
        await Promise.resolve();
      });
    }
    await waitFor(() => expect(result.current.slideThumbnail(4)).not.toBeNull());

    act(() =>
      useSharepicLiveStore.getState().upsertEntry(sixDeck.id, {
        canvasId: 'canvas-1',
        canvasType: 'freeform',
        version: 2,
        state: null,
        pages: sixPages.map((p) => ({ ...p, edited: true })),
      })
    );
    await waitFor(() => expect(result.current.slideThumbnail(4)).toBeNull());
  });

  it('does not let old-epoch renders poison the new epoch or the thumbnails', async () => {
    const { render, pending, control } = setup();
    const { result } = renderHook(() => useSliderDeckArtifact(sixDeck));
    await waitFor(() => expect(result.current.imageBase64).not.toBeNull());
    control.auto = false;
    render.mockClear();

    act(() => result.current.requestThumbnails());
    await act(async () => {});
    expect(pending).toHaveLength(3);

    // Chat edit lands while the old renders are still pending.
    act(() =>
      useSharepicLiveStore.getState().upsertEntry(sixDeck.id, {
        canvasId: 'canvas-1',
        canvasType: 'freeform',
        version: 2,
        state: null,
        pages: sixPages.map((p) => ({ ...p, edited: true })),
      })
    );
    await act(async () => {});
    const oldCalls = pending.splice(0).filter((c) => c.page.edited !== true);
    expect(oldCalls).toHaveLength(3);
    // New epoch's own selected-slide render is pending too; drop it for now.
    render.mockClear();

    await act(async () => {
      oldCalls.forEach((c) => c.resolve(`data:image/png;base64,old-${c.index}`));
      await Promise.resolve();
    });
    await act(async () => {});
    // Old workers stopped: no further old-page renders were started.
    expect(render.mock.calls.filter(([, page]) => page.edited !== true)).toHaveLength(0);

    control.auto = true;
    act(() => result.current.requestThumbnails());
    await waitFor(() =>
      expect(result.current.slideThumbnail(4)).toBe('data:image/png;base64,new-4')
    );
    expect(render).toHaveBeenCalledWith(
      'freeform',
      expect.objectContaining({ slide: 4, edited: true })
    );
    for (let i = 0; i < 6; i++) {
      expect(result.current.slideThumbnail(i) ?? '').not.toContain('old-');
    }
  });
});

describe('a creator deck corrected after the turn', () => {
  const slide = {
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    logo: false,
    items: [{ type: 'headline', lines: ['Frohen Advent'] }],
  };
  const resized = {
    creatorSpec: { locale: 'de-DE', format: 'story-portrait', slides: [slide, slide, slide] },
    attributions: [null, null, null],
    editorChangesDropped: true,
  };

  afterEach(() => {
    useSharepicReviewStore.setState({ reviewed: {}, checking: {} });
    useChatConfigStore.setState({ fetchSharepicState: undefined });
  });

  it('renders the corrected spec and leaves the canvas it let go of alone', async () => {
    const renderSharepic = vi.fn().mockResolvedValue('data:image/png;base64,preview');
    const fetchSharepicState = vi.fn();
    useChatConfigStore.setState({ renderSharepic, fetchSharepicState });
    useSharepicReviewStore.setState({ reviewed: { 'deck-1': resized } });

    const { result } = renderHook(() =>
      useSliderDeckArtifact({ ...deck, canvasId: 'c1' } as SharepicVariant)
    );

    expect(result.current.slideCount).toBe(3);
    await waitFor(() => expect(renderSharepic).toHaveBeenCalled());
    expect(renderSharepic.mock.calls[0]?.[1]).toMatchObject({
      creatorSpec: { format: 'story-portrait' },
      slide: 0,
    });
    expect(fetchSharepicState).not.toHaveBeenCalled();
  });
});
