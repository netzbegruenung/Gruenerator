import {
  type EarlyAccessAdminEntry,
  earlyAccessFeatureSchema,
  type EarlyAccessStage,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import NextTab from './NextTab';

const LIST = 'http://localhost/api/admin/early-access';
const entry = (over: Partial<EarlyAccessAdminEntry>): EarlyAccessAdminEntry => ({
  userId: 'u-1',
  name: 'Eva',
  email: 'eva@example.org',
  country: 'de-DE',
  feature: 'kalender',
  status: 'requested',
  requestedAt: '2026-12-26T10:00:00.000Z',
  grantedAt: null,
  ...over,
});

type Stages = Record<'de-DE' | 'de-AT', EarlyAccessStage>;
/** The answer of the admin list; what is not named is in „Next“. */
const answer = (entries: EarlyAccessAdminEntry[], stages: Record<string, Stages> = {}) =>
  HttpResponse.json({
    entries,
    features: earlyAccessFeatureSchema.options.map((feature) => ({
      feature,
      stages: stages[feature] ?? { 'de-DE': 'next', 'de-AT': 'next' },
    })),
  });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('NextTab, stages', () => {
  /** Serves the list and records what is saved. */
  const serve = (entries: EarlyAccessAdminEntry[], stages: Record<string, Stages> = {}) => {
    const saved: unknown[] = [];
    server.use(
      http.get(LIST, () => answer(entries, stages)),
      http.patch(`${LIST}/stages/:feature`, async ({ request, params }) => {
        saved.push([params.feature, await request.json()]);
        return HttpResponse.json({ unlocked: 1 });
      })
    );
    return saved;
  };
  const stageOf = (feature: string, country: string, stage: string) =>
    within(screen.getByRole('radiogroup', { name: `${feature} in ${country}` })).getByRole(
      'radio',
      {
        name: stage,
      }
    );

  it('opens a feature for one country only after naming what is open and who waits', async () => {
    const saved = serve([entry({ feature: 'meetings', country: 'de-AT' })]);
    const { user, container } = renderWithProviders(<NextTab />);
    expect(await screen.findByText('1 Person wartet')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(stageOf('Meetings', 'Österreich', 'Alle'));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Meetings in Österreich für alle öffnen?',
    });
    expect(dialog).toHaveTextContent('Datenschutzerklärung');
    expect(dialog).toHaveTextContent('1 Person wartet darauf und bekommt Bescheid.');
    expect(saved).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: 'Für alle öffnen' }));
    await waitFor(() => expect(saved).toEqual([['meetings', { country: 'de-AT', stage: 'all' }]]));
  });

  it('asks before it takes access away, and keeps the stage on cancel', async () => {
    const saved = serve([], { kalender: { 'de-DE': 'all', 'de-AT': 'next' } });
    const { user } = renderWithProviders(<NextTab />);
    await screen.findByText('Kalender');
    await user.click(stageOf('Kalender', 'Deutschland', 'Next'));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Kalender in Deutschland einschränken?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(stageOf('Kalender', 'Deutschland', 'Alle')).toBeChecked();
    expect(saved).toEqual([]);
  });

  it('puts a feature on „Next“ without a question', async () => {
    const saved = serve([], { parteitage: { 'de-DE': 'admins', 'de-AT': 'admins' } });
    const { user } = renderWithProviders(<NextTab />);
    await screen.findByText('Parteitage');
    await user.click(stageOf('Parteitage', 'Deutschland', 'Next'));
    await waitFor(() =>
      expect(saved).toEqual([['parteitage', { country: 'de-DE', stage: 'next' }]])
    );
  });
});

describe('NextTab, requests', () => {
  it('filters by feature and unlocks a request', async () => {
    let entries = [entry({}), entry({ userId: 'u-2', name: 'Kim', feature: 'meetings' })];
    let body: unknown = null;
    server.use(
      http.get(LIST, () => answer(entries)),
      http.put(`${LIST}/u-1/kalender`, async ({ request }) => {
        body = await request.json();
        entries = [entry({ status: 'granted', grantedAt: '2026-12-26T11:00:00.000Z' })];
        return HttpResponse.json({ status: 'granted' });
      })
    );
    const { user, container } = renderWithProviders(<NextTab />);
    await user.click(await screen.findByRole('tab', { name: 'Anfragen (2 offen)' }));
    expect(await screen.findByText('Kim')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('radio', { name: 'Kalender' }));
    expect(screen.queryByText('Kim')).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Kalender für Eva freischalten' }));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Kalender für Eva sperren' })).toBeChecked()
    );
    expect(body).toEqual({ granted: true });
  });

  it('shows the numbers and one row per person', async () => {
    const granted = { status: 'granted', grantedAt: '2026-12-26T11:00:00.000Z' } as const;
    server.use(
      http.get(LIST, () =>
        answer([
          entry({}),
          entry({ userId: 'u-2', name: 'Kim' }),
          entry({ feature: 'sites', ...granted }),
        ])
      )
    );
    const { user } = renderWithProviders(<NextTab />);
    await user.click(await screen.findByRole('tab', { name: /Anfragen/ }));
    expect(await screen.findAllByText('Eva')).toHaveLength(1);
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    expect(screen.getByText('Personen').parentElement).toHaveTextContent('Personen2');
    expect(screen.getByText('Offene Anfragen').parentElement).toHaveTextContent('2');
    expect(screen.getByText('2 offen, 0 freigeschaltet')).toBeInTheDocument();
    expect(screen.getByText('0 offen, 1 freigeschaltet')).toBeInTheDocument();
  });
});
