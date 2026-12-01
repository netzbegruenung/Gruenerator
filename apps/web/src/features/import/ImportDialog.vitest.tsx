import { DocsProvider } from '@gruenerator/docs';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { webAppDocsAdapter } from '../docs/docsAdapter';

import ImportDialog from './ImportDialog';

import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigate,
}));

const importDocumentFile = vi.fn<(adapter: unknown, file: File) => Promise<string>>();
vi.mock('../docs/importDocument', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  importDocumentFile: (adapter: unknown, file: File) => importDocumentFile(adapter, file),
}));

const pdf = () => new File(['%PDF-1.7'], 'antrag.pdf', { type: 'application/pdf' });

function renderDialog() {
  const view = renderWithProviders(
    <DocsProvider adapter={webAppDocsAdapter}>
      <ImportDialog open onOpenChange={() => {}} />
    </DocsProvider>
  );
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  return { ...view, input };
}

beforeEach(() => vi.clearAllMocks());

describe('ImportDialog — PDF', () => {
  it('asks what a PDF should become instead of importing it as text right away', async () => {
    const { user, input } = renderDialog();
    await user.upload(input, pdf());

    expect(await screen.findByRole('button', { name: /Als PDF bearbeiten/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Als Text-Dokument einlesen/ })).toBeInTheDocument();
    expect(importDocumentFile).not.toHaveBeenCalled();
  });

  it('opens the PDF in the PDF-Editor', async () => {
    let received: File | null = null;
    server.use(
      http.post('*/pdf-documents', async ({ request }) => {
        received = (await request.formData()).get('file') as File;
        return HttpResponse.json({ id: 'pdf-1' }, { status: 201 });
      })
    );
    const { user, input } = renderDialog();
    await user.upload(input, pdf());
    await user.click(await screen.findByRole('button', { name: /Als PDF bearbeiten/ }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/office/pdf-1'));
    expect(received).not.toBeNull();
    expect(importDocumentFile).not.toHaveBeenCalled();
  });

  it('keeps the text import as the second choice', async () => {
    importDocumentFile.mockResolvedValue('doc-7');
    const navigateToDocument = vi.spyOn(webAppDocsAdapter, 'navigateToDocument');
    navigateToDocument.mockImplementation(() => {});
    const { user, input } = renderDialog();
    await user.upload(input, pdf());
    await user.click(await screen.findByRole('button', { name: /Als Text-Dokument einlesen/ }));

    await waitFor(() => expect(navigateToDocument).toHaveBeenCalledWith('doc-7'));
    expect(importDocumentFile.mock.calls[0]?.[1].name).toBe('antrag.pdf');
    navigateToDocument.mockRestore();
  });

  it('shows the server sentence when the PDF-Editor refuses the file', async () => {
    server.use(
      http.post('*/pdf-documents', () =>
        HttpResponse.json({ error: 'Das PDF ist passwortgeschützt.' }, { status: 422 })
      )
    );
    const { user, input } = renderDialog();
    await user.upload(input, pdf());
    await user.click(await screen.findByRole('button', { name: /Als PDF bearbeiten/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Das PDF ist passwortgeschützt.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('has no axe violations on the choice step', async () => {
    const { user, input } = renderDialog();
    await user.upload(input, pdf());
    await screen.findByRole('button', { name: /Als PDF bearbeiten/ });
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
