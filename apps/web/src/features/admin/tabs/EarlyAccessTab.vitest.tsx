import { type EarlyAccessAdminEntry } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import EarlyAccessTab from './EarlyAccessTab';

const LIST = 'http://localhost/api/admin/early-access';
const entry = (over: Partial<EarlyAccessAdminEntry>): EarlyAccessAdminEntry => ({
  userId: 'u-1',
  name: 'Eva',
  email: 'eva@example.org',
  feature: 'terminumfragen',
  status: 'requested',
  requestedAt: '2026-12-26T10:00:00.000Z',
  grantedAt: null,
  ...over,
});

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('EarlyAccessTab', () => {
  it('filters by feature and unlocks a request', async () => {
    let entries = [entry({}), entry({ userId: 'u-2', name: 'Kim', feature: 'meetings' })];
    let body: unknown = null;
    server.use(
      http.get(LIST, () => HttpResponse.json({ entries })),
      http.put(`${LIST}/u-1/terminumfragen`, async ({ request }) => {
        body = await request.json();
        entries = [entry({ status: 'granted', grantedAt: '2026-12-26T11:00:00.000Z' })];
        return HttpResponse.json({ status: 'granted' });
      })
    );
    const { user, container } = renderWithProviders(<EarlyAccessTab />);
    expect(await screen.findByText('Kim')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('radio', { name: 'Grudels (1 offen)' }));
    expect(screen.queryByText('Kim')).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Grudels für Eva freischalten' }));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Grudels für Eva sperren' })).toBeChecked()
    );
    expect(body).toEqual({ granted: true });
  });
});
