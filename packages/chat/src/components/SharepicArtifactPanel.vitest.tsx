import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render as rtlRender, screen, within } from '@testing-library/react';
import { type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';
import { useSharepicAltStore } from '../stores/sharepicAltStore';
import { useSharepicLiveStore } from '../stores/sharepicLiveStore';
import { useSocialPostLiveStore } from '../stores/socialPostLiveStore';

import { SharepicArtifactPanel } from './SharepicArtifactPanel';

// Das Panel liest den Friends-Cache (Signale nur im Friend-Thread).
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const sharepic = {
  download: vi.fn(),
  openInStudio: vi.fn(),
};
const deck = {
  downloadZip: vi.fn(),
  openInStudio: vi.fn(),
};

const sharepicState = {
  canvasId: 'c1' as string | null,
  headVersion: 1,
  viewVersion: null as number | null,
  showStepper: false,
};
const deckState = {
  selectSlide: vi.fn(),
  requestThumbnails: vi.fn(),
  labelled: true,
  slideCount: 3,
  canvasId: 'c2' as string | null,
  selectedIndex: 0,
};

const generateSlideAltTexts = vi.hoisted(() => vi.fn());
const saveSharepicAltText = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({
    texte: { generateSlideAltTexts },
    threads: { saveSharepicAltText },
  }),
}));

vi.mock('../hooks/useSharepicArtifact', () => ({
  useSharepicArtifact: () => ({
    imageBase64: 'data:image/png;base64,AA',
    isRendering: false,
    renderError: null,
    ...sharepicState,
    label: 'Zitat',
    stepToVersion: vi.fn(),
    restoreViewVersion: vi.fn(),
    download: sharepic.download,
    openInStudio: sharepic.openInStudio,
  }),
}));

vi.mock('../hooks/useSliderDeckArtifact', () => ({
  useSliderDeckArtifact: () => ({
    imageBase64: 'data:image/png;base64,AA',
    imageAltText: 'Karussell',
    isRendering: false,
    renderError: null,
    isExporting: false,
    canvasId: deckState.canvasId,
    slideCount: deckState.slideCount,
    renderSlide: async () => 'data:image/png;base64,AA',
    selectedIndex: deckState.selectedIndex,
    selectSlide: deckState.selectSlide,
    slideThumbnail: () => null,
    requestThumbnails: deckState.requestThumbnails,
    headVersion: 1,
    viewVersion: null,
    showStepper: false,
    canDownloadZip: true,
    stepToVersion: vi.fn(),
    restoreViewVersion: vi.fn(),
    downloadZip: deck.downloadZip,
    openInStudio: deck.openInStudio,
  }),
}));

const base = {
  variantId: 'v1',
  canvasId: null,
  canvasType: 'zitat' as never,
  initialProps: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(sharepicState, {
    canvasId: 'c1',
    headVersion: 1,
    viewVersion: null,
    showStepper: false,
  });
  deckState.canvasId = 'c2';
  deckState.slideCount = 3;
  deckState.selectedIndex = 0;
});
afterEach(() => {
  useSharepicAltStore.setState({ byVariant: {} });
  useAgentStore.setState({ currentThreadId: null });
  useChatConfigStore.setState({ openArtifactShare: undefined });
  useSharepicLiveStore.getState().setActiveVariant(null);
  useSocialPostLiveStore.getState().setActivePost(null);
});

describe('SharepicArtifactPanel', () => {
  it('uses the alt text only once the person confirmed the suggestion', async () => {
    generateSlideAltTexts.mockResolvedValue({
      status: 200,
      body: { altTexts: ['Sharepic mit dem Zitat „Mehr Bus“.'] },
    });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, altText: 'Mehr Bus' });
    render(<SharepicArtifactPanel />);

    expect(screen.getByRole('img', { name: 'Zitat-Sharepic' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));
    await screen.findByRole('textbox', { name: 'Alt-Text' });
    expect(generateSlideAltTexts).toHaveBeenCalledWith({
      body: { slides: [{ imageBase64: 'data:image/png;base64,AA', texts: ['Mehr Bus'] }] },
    });
    // Suggested, not yet confirmed: the image keeps its plain name.
    expect(screen.getByRole('img', { name: 'Zitat-Sharepic' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(
      screen.getByRole('img', { name: 'Sharepic mit dem Zitat „Mehr Bus“.' })
    ).toBeInTheDocument();
  });

  // #6269: carousels get the same confirm flow, one alt text per slide.
  it('confirms an alt text per carousel slide', async () => {
    generateSlideAltTexts.mockResolvedValue({ status: 200, body: { altTexts: ['Folie eins'] } });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}, {}, {}] });
    render(<SharepicArtifactPanel />);

    expect(screen.getByRole('img', { name: 'Karussell' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));
    await screen.findByRole('textbox', { name: 'Alt-Text' });
    expect(generateSlideAltTexts).toHaveBeenCalledWith({
      body: { slides: [{ imageBase64: 'data:image/png;base64,AA', texts: [] }] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(screen.getByRole('img', { name: 'Folie eins' })).toBeInTheDocument();

    // The next slide is another image: the confirmed text stays on slide one.
    deckState.selectedIndex = 1;
    act(() => useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}, {}, {}] }));
    expect(screen.getByRole('img', { name: 'Karussell' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alt-Text vorschlagen' })).toBeInTheDocument();
  });

  // #6269: a confirmed alt text is saved on the thread and shown again after a reload.
  it('saves a confirmed alt text on the thread', async () => {
    saveSharepicAltText.mockResolvedValue({ status: 200, body: { success: true } });
    generateSlideAltTexts.mockResolvedValue({ status: 200, body: { altTexts: ['Ein Zitat'] } });
    useAgentStore.setState({ currentThreadId: 't1' });
    useSharepicLiveStore.getState().setActiveVariant(base);
    render(<SharepicArtifactPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));
    await screen.findByRole('textbox', { name: 'Alt-Text' });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(saveSharepicAltText).toHaveBeenCalledWith({
      params: { threadId: 't1', variantId: 'v1' },
      body: { version: 1, slide: 0, text: 'Ein Zitat' },
    });
  });

  it('shows the alt text saved on the variant after a reload', () => {
    useSharepicLiveStore
      .getState()
      .setActiveVariant({ ...base, confirmedAlts: { '1:0': 'Gespeichert' } });
    render(<SharepicArtifactPanel />);

    expect(screen.getByRole('img', { name: 'Gespeichert' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Alt-Text' })).toHaveTextContent('Gespeichert');
    expect(screen.queryByRole('button', { name: 'Alt-Text vorschlagen' })).toBeNull();
  });

  it('shows the alt text saved for one carousel slide only on that slide', () => {
    deckState.selectedIndex = 1;
    useSharepicLiveStore
      .getState()
      .setActiveVariant({ ...base, pages: [{}, {}, {}], confirmedAlts: { '1:1': 'Folie zwei' } });
    render(<SharepicArtifactPanel />);
    expect(screen.getByRole('img', { name: 'Folie zwei' })).toBeInTheDocument();
  });

  it('keeps an alt text confirmed on an older version off the head image', async () => {
    generateSlideAltTexts.mockResolvedValue({ status: 200, body: { altTexts: ['Version zwei'] } });
    Object.assign(sharepicState, { headVersion: 3, viewVersion: 2, showStepper: true });
    useSharepicLiveStore.getState().setActiveVariant(base);
    render(<SharepicArtifactPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));
    await screen.findByRole('textbox', { name: 'Alt-Text' });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(screen.getByRole('img', { name: 'Version zwei' })).toBeInTheDocument();

    // Back to the head: its image is a different one, the text must not follow.
    Object.assign(sharepicState, { viewVersion: null });
    // Re-render through the store, as a live update would.
    act(() => useSharepicLiveStore.getState().setActiveVariant({ ...base }));
    expect(screen.getByRole('img', { name: 'Zitat-Sharepic' })).toBeInTheDocument();
  });

  it('shows the shared header with download and studio actions, no mode pill or dialog', () => {
    useSharepicLiveStore.getState().setActiveVariant(base);
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Sharepic')).toBeInTheDocument();
    expect(screen.queryByText('Sharepic-Modus')).toBeNull();
    expect(screen.queryByText(/Beschreibe Änderungen/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Im Studio öffnen/ }));
    expect(sharepic.openInStudio).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  describe('Friend-Signale', () => {
    const signalFetch = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response(null, { status: 204 }))
    );
    const renderInFriendThread = () => {
      const client = new QueryClient();
      client.setQueryData(['friends'], [{ id: 'social', threadId: 't-friend' }]);
      useAgentStore.setState({ currentThreadId: 't-friend' });
      useSharepicLiveStore.getState().setActiveVariant(base);
      rtlRender(
        <QueryClientProvider client={client}>
          <SharepicArtifactPanel />
        </QueryClientProvider>
      );
    };
    const signals = () =>
      signalFetch.mock.calls.map(
        (c) => JSON.parse((c[1] as unknown as RequestInit).body as string) as { kind: string }
      );
    beforeEach(() => {
      signalFetch.mockClear();
      useChatConfigStore.setState({ fetch: signalFetch });
    });

    it('reports a download only when something was exported', async () => {
      renderInFriendThread();
      sharepic.download.mockResolvedValueOnce(false);
      fireEvent.click(screen.getByRole('button', { name: 'Herunterladen' }));
      await act(async () => {});
      expect(signalFetch).not.toHaveBeenCalled();

      sharepic.download.mockResolvedValueOnce(true);
      fireEvent.click(screen.getByRole('button', { name: 'Herunterladen' }));
      await act(async () => {});
      expect(signals()).toEqual([expect.objectContaining({ kind: 'downloaded' })]);
    });

    it('reports opening in the studio', () => {
      renderInFriendThread();
      fireEvent.click(screen.getByRole('button', { name: /Im Studio öffnen/ }));
      expect(signals()).toEqual([expect.objectContaining({ kind: 'opened_editor' })]);
    });

    it('stays silent outside a friend thread', async () => {
      useAgentStore.setState({ currentThreadId: 't-other' });
      useSharepicLiveStore.getState().setActiveVariant(base);
      render(<SharepicArtifactPanel />);
      sharepic.download.mockResolvedValueOnce(true);
      fireEvent.click(screen.getByRole('button', { name: 'Herunterladen' }));
      fireEvent.click(screen.getByRole('button', { name: /Im Studio öffnen/ }));
      await act(async () => {});
      expect(signalFetch).not.toHaveBeenCalled();
    });
  });

  it('offers quick text and background edits for a canvas-backed single sharepic', () => {
    useChatConfigStore.setState({ applySharepicOps: vi.fn() });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, canvasType: 'dreizeilen' });
    render(<SharepicArtifactPanel />);

    expect(screen.getByRole('button', { name: /Hintergrund tauschen/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Text bearbeiten/ }));
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeInTheDocument();
    useChatConfigStore.setState({ applySharepicOps: undefined });
  });

  it('disables the quick edits while an older version is viewed', () => {
    useChatConfigStore.setState({ applySharepicOps: vi.fn() });
    Object.assign(sharepicState, { headVersion: 3, viewVersion: 2, showStepper: true });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, canvasType: 'dreizeilen' });
    render(<SharepicArtifactPanel />);

    expect(screen.getByRole('button', { name: /Text bearbeiten/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Hintergrund tauschen/ })).toBeDisabled();
    useChatConfigStore.setState({ applySharepicOps: undefined });
  });

  it('carries no quick-edit draft over to another variant', () => {
    useChatConfigStore.setState({ applySharepicOps: vi.fn() });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, canvasType: 'dreizeilen' });
    render(<SharepicArtifactPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Text bearbeiten/ }));
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Entwurf' } });
    act(() => {
      useSharepicLiveStore
        .getState()
        .setActiveVariant({ ...base, variantId: 'other', canvasType: 'dreizeilen' });
    });
    // No draft of the old variant survives on the new one.
    expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
    useChatConfigStore.setState({ applySharepicOps: undefined });
  });

  it('mints a variant without a canvas before opening the quick edit', async () => {
    sharepicState.canvasId = null;
    const mintSharepicCanvas = vi.fn().mockResolvedValue('c9');
    useChatConfigStore.setState({ applySharepicOps: vi.fn(), mintSharepicCanvas });
    useAgentStore.setState({ currentThreadId: 't1' });
    useSharepicLiveStore.getState().setActiveVariant({ ...base, canvasType: 'dreizeilen' });
    render(<SharepicArtifactPanel />);

    fireEvent.click(screen.getByRole('button', { name: /Text bearbeiten/ }));
    expect(await screen.findByRole('button', { name: 'Übernehmen' })).toBeInTheDocument();
    expect(mintSharepicCanvas).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1', canvasType: 'dreizeilen' }),
      't1'
    );
    expect(useSharepicLiveStore.getState().entries.v1?.canvasId).toBe('c9');
    useChatConfigStore.setState({ applySharepicOps: undefined, mintSharepicCanvas: undefined });
  });

  describe('chat creator sharepic (freeform)', () => {
    const creator = {
      ...base,
      canvasType: 'freeform' as never,
      initialProps: {
        attributions: [null],
        creatorSpec: {
          locale: 'de-DE',
          slides: [
            {
              background: { kind: 'farbe', color: 'tanne' },
              position: 'mitte',
              align: 'links',
              logo: false,
              items: [{ type: 'headline', lines: ['Mehr Busse'] }],
            },
          ],
        },
      },
    };
    afterEach(() => {
      useChatConfigStore.setState({ quickEditCreatorSharepic: undefined });
      useAgentStore.setState({ currentThreadId: null });
    });

    it('offers text and background edits and sends the spec patch to the host', async () => {
      const quickEditCreatorSharepic = vi.fn().mockResolvedValue({ ok: false, error: 'Nein.' });
      useChatConfigStore.setState({ quickEditCreatorSharepic });
      useAgentStore.setState({ currentThreadId: 't1' });
      useSharepicLiveStore.getState().setActiveVariant(creator);
      render(<SharepicArtifactPanel />);

      expect(screen.getByRole('button', { name: /Hintergrund tauschen/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Text bearbeiten/ }));
      fireEvent.change(screen.getByLabelText('Überschrift'), { target: { value: 'Mehr Bahnen' } });
      fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
      await vi.waitFor(() =>
        expect(quickEditCreatorSharepic).toHaveBeenCalledWith('t1', 'v1', {
          texts: [{ item: 0, text: 'Mehr Bahnen' }],
        })
      );
    });

    it('hides the quick edits without the host hook or without a thread', () => {
      useAgentStore.setState({ currentThreadId: 't1' });
      useSharepicLiveStore.getState().setActiveVariant(creator);
      render(<SharepicArtifactPanel />);
      expect(screen.queryByRole('button', { name: /Text bearbeiten/ })).toBeNull();
    });

    it('does not treat a variant without a creator spec as a creator sharepic', () => {
      useChatConfigStore.setState({ quickEditCreatorSharepic: vi.fn() });
      useAgentStore.setState({ currentThreadId: 't1' });
      useSharepicLiveStore.getState().setActiveVariant({ ...creator, initialProps: {} });
      render(<SharepicArtifactPanel />);
      expect(screen.queryByRole('button', { name: /Text bearbeiten/ })).toBeNull();
    });
  });

  it('hides the quick edits without the host hook', () => {
    useSharepicLiveStore.getState().setActiveVariant({ ...base, canvasType: 'dreizeilen' });
    render(<SharepicArtifactPanel />);
    expect(screen.queryByRole('button', { name: /Text bearbeiten/ })).toBeNull();
  });

  it('shows the slide count for a carousel and offers the ZIP download', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      ...base,
      pages: [{}, {}, {}],
    });
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('3 Folien')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alle als ZIP' }));
    expect(deck.downloadZip).toHaveBeenCalledTimes(1);
  });

  it('offers „Abspielen“ only for a carousel with at least two slides', () => {
    useSharepicLiveStore.getState().setActiveVariant(base);
    const single = render(<SharepicArtifactPanel />);
    expect(screen.queryByRole('button', { name: 'Abspielen' })).toBeNull();
    single.unmount();

    deckState.slideCount = 1;
    useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}] });
    const one = render(<SharepicArtifactPanel />);
    expect(screen.queryByRole('button', { name: 'Abspielen' })).toBeNull();
    one.unmount();

    deckState.slideCount = 3;
    useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}, {}, {}] });
    render(<SharepicArtifactPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Abspielen' }));
    expect(screen.getByRole('dialog', { name: 'Präsentation' })).toBeInTheDocument();
  });

  it('shows the version chip and restore only while a past version is viewed', () => {
    Object.assign(sharepicState, { headVersion: 3, viewVersion: 2, showStepper: true });
    useSharepicLiveStore.getState().setActiveVariant(base);
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Version 2 von 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vorherige Version' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nächste Version' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wiederherstellen' })).toBeInTheDocument();
  });

  it('omits restore when viewing the head version', () => {
    Object.assign(sharepicState, { headVersion: 3, viewVersion: null, showStepper: true });
    useSharepicLiveStore.getState().setActiveVariant(base);
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Version 3 von 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wiederherstellen' })).toBeNull();
  });

  it('renders a slide filmstrip button group and selects the clicked slide', () => {
    useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}, {}, {}] });
    render(<SharepicArtifactPanel />);

    const strip = screen.getByRole('group', { name: 'Folien' });
    const slides = within(strip).getAllByRole('button');
    expect(slides).toHaveLength(3);
    expect(slides[0]).toHaveAttribute('aria-current', 'true');
    expect(slides[1]).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('1/3')).toBeNull();
    fireEvent.click(slides[1]!);
    expect(deckState.selectSlide).toHaveBeenCalledWith(1);
    expect(deckState.requestThumbnails).toHaveBeenCalled();
  });

  it('does not repeat the title as subtitle for an unlabelled carousel', () => {
    useSharepicLiveStore.getState().setActiveVariant({ ...base, pages: [{}, {}, {}] });
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('3 Folien')).toBeInTheDocument();
    expect(screen.queryByText('Karussell · 3 Folien')).toBeNull();
  });

  it('keeps the combined subtitle when the carousel has a label', () => {
    useSharepicLiveStore
      .getState()
      .setActiveVariant({ ...base, label: 'Klima', pages: [{}, {}, {}] });
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Karussell · 3 Folien')).toBeInTheDocument();
  });

  it('titles a revised sharepic by its first slide and marks the revision', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      ...base,
      initialProps: { revisionOf: 'v0' },
      label: 'Überarbeitet',
      altText: 'Freibad bleibt offen',
    });
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Freibad bleibt offen')).toBeInTheDocument();
    expect(screen.getByText('Sharepic · überarbeitet')).toBeInTheDocument();
    expect(screen.queryByText('Überarbeitet')).toBeNull();
  });

  it('shows „Sharepic“ once for an unnamed sharepic', () => {
    useSharepicLiveStore.getState().setActiveVariant({ ...base, label: 'Sharepic' });
    render(<SharepicArtifactPanel />);

    expect(screen.getAllByText('Sharepic')).toHaveLength(1);
  });

  it('shows exactly one copy button in the post-only panel', () => {
    useSocialPostLiveStore.getState().setActivePost({
      postId: 'p1',
      post: {
        postId: 'p1',
        platform: 'instagram',
        text: 'Hallo',
        charCount: 5,
        version: 1,
      } as never,
    } as never);
    render(<SharepicArtifactPanel />);

    expect(screen.getAllByRole('button', { name: /kopieren/i })).toHaveLength(1);
  });

  describe('Teilen', () => {
    it('is absent without the host callback', () => {
      useSharepicLiveStore.getState().setActiveVariant(base);
      render(<SharepicArtifactPanel />);
      expect(screen.queryByRole('button', { name: /Teilen/ })).toBeNull();
    });

    it('is absent without a canvas id', () => {
      useChatConfigStore.setState({ openArtifactShare: vi.fn() });
      sharepicState.canvasId = null;
      useSharepicLiveStore.getState().setActiveVariant(base);
      render(<SharepicArtifactPanel />);
      expect(screen.queryByRole('button', { name: /Teilen/ })).toBeNull();
    });

    it('opens the canvas share target for a sharepic', () => {
      const open = vi.fn();
      useChatConfigStore.setState({ openArtifactShare: open });
      useSharepicLiveStore.getState().setActiveVariant(base);
      render(<SharepicArtifactPanel />);
      fireEvent.click(screen.getByRole('button', { name: /Teilen/ }));
      expect(open).toHaveBeenCalledWith({ kind: 'canvas', canvasId: 'c1', title: 'Zitat' });
    });

    it('opens the canvas share target for a carousel', () => {
      const open = vi.fn();
      useChatConfigStore.setState({ openArtifactShare: open });
      useSharepicLiveStore
        .getState()
        .setActiveVariant({ ...base, label: 'Freibad', pages: [{}, {}, {}] });
      render(<SharepicArtifactPanel />);
      fireEvent.click(screen.getByRole('button', { name: /Teilen/ }));
      expect(open).toHaveBeenCalledWith({ kind: 'canvas', canvasId: 'c2', title: 'Freibad' });
    });
  });
});
