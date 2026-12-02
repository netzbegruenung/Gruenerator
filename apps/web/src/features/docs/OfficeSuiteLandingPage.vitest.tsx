import { http, HttpResponse } from 'msw';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';

import OfficeSuiteLandingPage from './OfficeSuiteLandingPage';

import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigate,
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    error: (m: string): void => {
      toastError(m);
    },
  },
}));

// The composer + library are covered elsewhere; this suite is about the PDF entry point.
vi.mock('./DocsPage', () => ({
  DocumentsContent: ({ officeStripExtra }: { officeStripExtra?: ReactNode }) => (
    <div>{officeStripExtra}</div>
  ),
}));

const pdf = () => new File(['%PDF-1.7'], 'antrag.pdf', { type: 'application/pdf' });

beforeEach(() => vi.clearAllMocks());

describe('OfficeSuiteLandingPage — PDF öffnen', () => {
  it('uploads the file and opens the editor', async () => {
    let received: File | null = null;
    server.use(
      http.post('*/pdf-documents', async ({ request }) => {
        const form = await request.formData();
        received = form.get('file') as File;
        return HttpResponse.json({ id: 'doc-1' }, { status: 201 });
      })
    );
    const { user } = renderWithProviders(<OfficeSuiteLandingPage />);

    await user.upload(screen.getByLabelText('PDF öffnen'), pdf());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/office/doc-1'));
    expect(received).not.toBeNull();
    expect((received as unknown as Blob).type).toBe('application/pdf');
  });

  it('shows the server sentence on 422', async () => {
    server.use(
      http.post('*/pdf-documents', () =>
        HttpResponse.json({ error: 'Das PDF ist passwortgeschützt.' }, { status: 422 })
      )
    );
    const { user } = renderWithProviders(<OfficeSuiteLandingPage />);
    await user.upload(screen.getByLabelText('PDF öffnen'), pdf());
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Das PDF ist passwortgeschützt.'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the size sentence on 413', async () => {
    server.use(http.post('*/pdf-documents', () => new HttpResponse(null, { status: 413 })));
    const { user } = renderWithProviders(<OfficeSuiteLandingPage />);
    await user.upload(screen.getByLabelText('PDF öffnen'), pdf());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Die Datei ist zu groß (höchstens 50 MB).')
    );
  });

  it('falls back to a generic sentence on other errors', async () => {
    server.use(http.post('*/pdf-documents', () => new HttpResponse(null, { status: 500 })));
    const { user } = renderWithProviders(<OfficeSuiteLandingPage />);
    await user.upload(screen.getByLabelText('PDF öffnen'), pdf());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Das PDF konnte nicht geöffnet werden.')
    );
  });

  it('disables the pill while uploading', async () => {
    // Held open until the assertion ran: a fixed delay raced the check on slow CI runners.
    let release: () => void = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    server.use(
      http.post('*/pdf-documents', async () => {
        await held;
        return HttpResponse.json({ id: 'doc-2' }, { status: 201 });
      })
    );
    const { user } = renderWithProviders(<OfficeSuiteLandingPage />);
    await user.upload(screen.getByLabelText('PDF öffnen'), pdf());
    expect(await screen.findByRole('button', { name: 'PDF wird geladen …' })).toBeDisabled();
    release();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/office/doc-2'));
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<OfficeSuiteLandingPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
