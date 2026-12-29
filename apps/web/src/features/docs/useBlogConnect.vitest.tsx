import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, useParams, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';

import CollabDocRoute from './CollabDocRoute';
import { useBlogConnect } from './useBlogConnect';

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({
    sites: { listSites: () => Promise.resolve({ status: 200, body: { sites: [] } }) },
  }),
}));
vi.mock('@gruenerator/docs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDuplicateDocument: () => ({ mutateAsync: () => Promise.resolve({ id: 'copy' }) }),
}));
// Neither document is cached, so the route shows its skeleton between them.
vi.mock('../../utils/platformFetch', () => ({
  platformFetch: (url: string) =>
    Promise.resolve(
      new Response(JSON.stringify({ id: url.split('/').at(-1), document_subtype: 'docs' }))
    ),
}));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1' }, isAuthResolved: true }),
}));
// Stands for the editor: it owns the copy, not the original.
vi.mock('./officeEditors', () => ({
  loadDocsEditor: () => Promise.resolve({ default: Editor }),
  loadSheetsEditor: vi.fn(),
  loadPresentationsEditor: vi.fn(),
  loadPdfEditor: vi.fn(),
  loadCollabDocRoute: vi.fn(),
  loadOfficeEditor: vi.fn(),
}));

function Editor() {
  const id = useParams<{ id: string }>().id ?? null;
  const location = useLocation();
  const state: unknown = location.state;
  const navigate = useNavigate();
  const { openConnect, connectDialog } = useBlogConnect({
    documentId: id,
    ownsDocument: id === 'copy',
    userId: 'u1',
    onConnected: vi.fn(),
  });
  return (
    <>
      <output data-testid="location">{`${location.pathname} ${JSON.stringify(state)}`}</output>
      <button type="button" onClick={openConnect}>
        Verwenden
      </button>
      <button type="button" onClick={() => void navigate(-1)}>
        Verlauf zurück
      </button>
      <button type="button" onClick={() => void navigate(1)}>
        Verlauf vor
      </button>
      {connectDialog}
    </>
  );
}

describe('„Als Blogartikel verwenden“ auf einem fremden Dokument', () => {
  it('führt nach „Duplizieren“ den Dialog auf der Kopie weiter, und nur einmal', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/office/:id" element={<CollabDocRoute />} />
      </Routes>,
      { route: '/office/original' }
    );
    await user.click(await screen.findByRole('button', { name: 'Verwenden' }));
    await user.click(await screen.findByRole('button', { name: 'Duplizieren' }));

    // The copy's dialog, not the one asking to duplicate.
    expect(await screen.findByRole('link', { name: 'Website anlegen' })).toBeInTheDocument();
    // Nothing left in the history entry that a reload would read again. An effect clears it,
    // so the dialog can be there a moment earlier.
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/office/copy null')
    );

    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    await user.click(screen.getByRole('button', { name: 'Verlauf zurück' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/office/original')
    );
    await user.click(screen.getByRole('button', { name: 'Verlauf vor' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/office/copy'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
