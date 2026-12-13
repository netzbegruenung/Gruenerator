import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';

import { PdfArtifactView } from './PdfArtifactView';

const configFetch = vi.fn();
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();
let counter = 0;

beforeEach(() => {
  counter = 0;
  createObjectURL.mockReset().mockImplementation(() => `blob:mock-${++counter}`);
  revokeObjectURL.mockReset();
  configFetch.mockReset().mockResolvedValue({
    ok: true,
    blob: () => Promise.resolve(new Blob(['%PDF-1.7'], { type: 'application/pdf' })),
  });
  vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
  useChatConfigStore.setState({ fetch: configFetch as unknown as typeof globalThis.fetch });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PdfArtifactView', () => {
  it('renders the fetched PDF as a blob iframe', async () => {
    render(<PdfArtifactView url="/api/a.pdf" title="Fact Sheet" />);

    const frame = await screen.findByTitle('Fact Sheet');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame).toHaveAttribute('src', 'blob:mock-1');
    expect(configFetch).toHaveBeenCalledWith('/api/a.pdf', { method: 'GET' });
  });

  it('reports an expired asset (404)', async () => {
    configFetch.mockResolvedValue({ ok: false, status: 404 });
    render(<PdfArtifactView url="/api/a.pdf" title="Fact Sheet" />);

    expect(await screen.findByText('PDF nicht mehr verfügbar')).toBeInTheDocument();
    expect(screen.queryByTitle('Fact Sheet')).not.toBeInTheDocument();
  });

  it('reports other failures as load errors and retries on demand', async () => {
    configFetch.mockResolvedValueOnce({ ok: false, status: 503 });
    render(<PdfArtifactView url="/api/a.pdf" title="Fact Sheet" />);

    expect(await screen.findByText('PDF konnte nicht geladen werden')).toBeInTheDocument();
    expect(screen.queryByText('PDF nicht mehr verfügbar')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));

    expect(await screen.findByTitle('Fact Sheet')).toHaveAttribute('src', 'blob:mock-1');
  });

  it('treats a network error as a load error', async () => {
    configFetch.mockRejectedValueOnce(new Error('offline'));
    render(<PdfArtifactView url="/api/a.pdf" title="Fact Sheet" />);

    expect(await screen.findByText('PDF konnte nicht geladen werden')).toBeInTheDocument();
  });

  it('revokes the blob URL on unmount', async () => {
    const { unmount } = render(<PdfArtifactView url="/api/a.pdf" title="Fact Sheet" />);
    await screen.findByTitle('Fact Sheet');

    unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-1');
  });

  it('revokes the old blob URL when the url changes', async () => {
    const { rerender } = render(<PdfArtifactView url="/api/a.pdf" title="A" />);
    await screen.findByTitle('A');

    rerender(<PdfArtifactView url="/api/b.pdf" title="B" />);

    await waitFor(() => expect(screen.getByTitle('B')).toHaveAttribute('src', 'blob:mock-2'));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-1');
  });
});
