import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { type ShareLink } from '@gruenerator/wolke';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeAll, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import WolkeConnectionCard from './WolkeConnectionCard';

vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useConfirm: () => vi.fn(),
}));
vi.mock('./ShareWolkeLinkDialog', () => ({ default: () => null }));

const REFUSAL = 'Diese Freigabe erlaubt kein Bearbeiten.';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

/**
 * GRUENERATOR-NF: der Server lehnt den Haken mit 400 ab, die Karte sagt warum.
 * Ohne Status galt das als unklassifizierter Fehler und landete in GlitchTip,
 * ohne `silent` stand ein zweiter, allgemeiner Toast daneben.
 */
it('explains a refused write switch itself and keeps the HTTP status', async () => {
  server.use(
    http.put('http://localhost/api/nextcloud/share-links/a', () =>
      HttpResponse.json(
        { error: 'Share is not editable', code: 'no_write_permission', message: REFUSAL },
        { status: 400 }
      )
    )
  );
  const failed = vi.fn();
  const queryClient = new QueryClient({
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        failed(error, mutation.meta);
      },
    }),
  });
  const onError = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <WolkeConnectionCard shareLink={{ id: 'a', label: 'Fotos' } as ShareLink} onError={onError} />
    </QueryClientProvider>
  );

  await userEvent.click(screen.getByRole('switch', { name: /ablegen und umsortieren/ }));

  await waitFor(() => expect(onError).toHaveBeenCalledOnce());
  expect(onError).toHaveBeenCalledWith(expect.stringContaining(REFUSAL));
  expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 400 }), {
    silent: true,
  });
});
