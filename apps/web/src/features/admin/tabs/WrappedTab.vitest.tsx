/**
 * Die Wrapped-Seite ersetzt den GitHub-Workflow. Zwei Dinge sind Vertrag:
 * ein Lauf schickt genau das, was die Person gewählt hat (Story, Leeren-Auswahl),
 * und alles, was eine veröffentlichte Story wieder zum Entwurf macht oder alles
 * freigibt, läuft erst nach Bestätigung.
 */
import { type WrappedAdminStatus } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders, screen, waitFor, within } from '../../../test-utils';

import WrappedTab from './WrappedTab';

const getStatus = vi.hoisted(() => vi.fn());
const run = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({ adminWrapped: { getStatus, run } }),
}));

const STATUS: WrappedAdminStatus = {
  edition: '2026',
  from: '2026-01-01',
  to: '2026-12-01',
  adminOnly: true,
  snapshots: [
    {
      ref: 'platform',
      name: 'Plattform',
      computedAt: '2026-12-03T14:38:00.000Z',
      publishedAt: null,
    },
    {
      ref: 'hessen',
      name: 'Hessen',
      computedAt: '2026-12-03T14:38:00.000Z',
      publishedAt: '2026-12-04T10:00:00.000Z',
    },
    { ref: 'saarland', name: 'Saarland', computedAt: null, publishedAt: null },
  ],
};

beforeEach(() => {
  getStatus.mockReset().mockResolvedValue({ status: 200, body: STATUS });
  run.mockReset();
});

describe('WrappedTab', () => {
  it('rechnet eine Story mit der gewählten Leeren-Auswahl', async () => {
    run.mockResolvedValue({
      status: 200,
      body: {
        action: 'compute',
        edition: '2026',
        rows: [
          { ref: 'saarland', status: 'written', documents: 114, dated: 114, topics: 5, quizzes: 1 },
        ],
      },
    });
    const { user, container } = renderWithProviders(<WrappedTab />);

    const saarland = await screen.findByRole('group', { name: 'Beim Rechnen leeren für Saarland' });
    await user.click(within(saarland).getByRole('checkbox', { name: 'Köpfe' }));
    await user.click(screen.getByRole('button', { name: 'Saarland neu rechnen' }));

    await waitFor(() =>
      expect(run).toHaveBeenCalledWith({
        body: { action: 'compute', lv: 'saarland', omit: ['saarland:persons'] },
      })
    );
    expect(await screen.findByText(/Neu gerechnet · 114 datierte Dokumente/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vorschau von Hessen' })).toHaveAttribute(
      'href',
      '/wrapped/hessen?preview=1'
    );
    expect(screen.queryByRole('link', { name: 'Vorschau von Saarland' })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('fragt nach, bevor eine veröffentlichte Story wieder zum Entwurf wird', async () => {
    run.mockResolvedValue({
      status: 200,
      body: { action: 'compute', edition: '2026', rows: [] },
    });
    const { user } = renderWithProviders(<WrappedTab />);

    await user.click(await screen.findByRole('button', { name: 'Hessen neu rechnen' }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      '„Hessen“ ist veröffentlicht und wird durch das Neurechnen wieder zum Entwurf.'
    );

    await user.click(screen.getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith({ body: { action: 'compute', lv: 'hessen', omit: [] } })
    );
  });

  it('prüft die Abdeckung ohne Rückfrage, gibt alles erst nach Bestätigung frei', async () => {
    run.mockResolvedValue({ status: 200, body: { action: 'dry', edition: '2026', rows: [] } });
    const { user } = renderWithProviders(<WrappedTab />);

    await user.click(await screen.findByRole('button', { name: 'Abdeckung prüfen' }));
    await waitFor(() => expect(run).toHaveBeenCalledWith({ body: { action: 'dry' } }));

    await user.click(screen.getByRole('button', { name: 'Alle veröffentlichen' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Alle gerechneten Stories');
    expect(run).toHaveBeenCalledTimes(1);
  });
});
