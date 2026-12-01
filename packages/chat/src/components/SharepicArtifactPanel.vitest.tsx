import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSharepicLiveStore } from '../stores/sharepicLiveStore';

import { SharepicArtifactPanel } from './SharepicArtifactPanel';

const sharepic = {
  download: vi.fn(),
  openInStudio: vi.fn(),
};
const deck = {
  downloadZip: vi.fn(),
  openInStudio: vi.fn(),
};

vi.mock('../hooks/useSharepicArtifact', () => ({
  useSharepicArtifact: () => ({
    imageBase64: 'data:image/png;base64,AA',
    isRendering: false,
    renderError: null,
    headVersion: 1,
    viewVersion: null,
    showStepper: false,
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
    slideCount: 3,
    selectedIndex: 0,
    selectSlide: vi.fn(),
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

beforeEach(() => vi.clearAllMocks());
afterEach(() => useSharepicLiveStore.getState().setActiveVariant(null));

describe('SharepicArtifactPanel', () => {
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

  it('shows the slide count for a carousel and offers the ZIP download', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      ...base,
      pages: [{}, {}, {}],
    });
    render(<SharepicArtifactPanel />);

    expect(screen.getByText('Karussell · 3 Folien')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alle als ZIP' }));
    expect(deck.downloadZip).toHaveBeenCalledTimes(1);
  });
});
