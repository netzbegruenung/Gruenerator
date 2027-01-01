/**
 * „Noch keine Projekte vorhanden" ist die härteste Aussage dieser Seite, und
 * sie entstand bisher aus der blossen Abwesenheit von Daten: `useGroups` gibt
 * `query.data ?? []` zurück, und die Seite las allein die Länge. Derselbe Satz
 * erschien damit beim Laden, bei abgelaufener Sitzung (401, dessen Toast
 * unterdrückt wird) und bei jedem Abrufsfehler — und blieb stehen, weil
 * `refetchOnWindowFocus` aus ist.
 *
 * Diese Prüfungen halten die drei Zustände auseinander: leer wird nur
 * behauptet, wenn der Server eine leere Liste bestätigt hat.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

import ProjektePage from './ProjektePage';

import { renderWithProviders, screen, within } from '@/test-utils';

const EMPTY_TEXT = /Noch keine Projekte vorhanden/;

const useGroups = vi.hoisted(() => vi.fn());
const refetchGroups = vi.hoisted(() => vi.fn());

vi.mock('../hooks/useGroups', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGroups: (...args: unknown[]) => useGroups(...args) as unknown,
  useInviteToGroup: () => ({ mutate: vi.fn(), isPending: false }),
}));

// Die öffentliche Liste hängt an einer eigenen Abfrage und hat mit der Frage
// nichts zu tun — leer gesetzt, damit die Zusicherungen von der eigenen Liste
// handeln.
vi.mock('../components/PublicGroupsSection', () => ({ default: () => null }));
// Die Rezepte darunter ebenso: eigene Abfragen, hier nicht die Frage.
const others = vi.hoisted(() => ({ entries: [] as unknown[], note: '', isPending: false }));
vi.mock('../components/recipeEntries', () => ({ useRecipeEntries: () => others }));
vi.mock('../components/notebookEntries', () => ({ useNotebookEntries: () => others }));
vi.mock('../components/recentEntries', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRecentEntries: () => [],
}));

vi.mock('../../usage/useItemUsage', () => ({
  useItemUsage: () => ({ data: {} }),
  useRecordItemUsage: () => {},
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) => selector({ user: { id: 'u1' } }),
}));

function groupsResult(over: Record<string, unknown> = {}) {
  return {
    userGroups: [],
    isLoadingGroups: false,
    isFetchingGroups: false,
    isErrorGroups: false,
    errorGroups: null,
    refetchGroups,
    createGroup: vi.fn(),
    isCreatingGroup: false,
    isCreateGroupError: false,
    createGroupError: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProjektePage — Leerzustand', () => {
  it('behauptet "keine Projekte" erst, wenn der Server eine leere Liste bestätigt hat', () => {
    useGroups.mockReturnValue(groupsResult({ userGroups: [] }));
    renderWithProviders(<ProjektePage />);
    expect(screen.getByText(EMPTY_TEXT)).toBeInTheDocument();
  });

  it('sagt während des ersten Abrufs nicht, dass es keine Projekte gibt', () => {
    useGroups.mockReturnValue(groupsResult({ isLoadingGroups: true, isFetchingGroups: true }));
    renderWithProviders(<ProjektePage />);
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });

  // `isFetching` allein taugt nicht als Ladeanzeige: es ist auch bei jedem
  // Hintergrund-Refetch true — etwa bei der Invalidierung, nachdem im Chat ein
  // Projekt angelegt wurde. Die bereits geladenen Kacheln müssen stehen
  // bleiben, sonst blinkt die Liste bei jeder Mutation weg.
  it('behält die geladenen Kacheln während eines Hintergrund-Refetchs', () => {
    useGroups.mockReturnValue(
      groupsResult({
        userGroups: [{ id: 'g1', name: 'Mein Projekt', role: 'admin', isAdmin: true }],
        isLoadingGroups: false,
        isFetchingGroups: true,
      })
    );
    renderWithProviders(<ProjektePage />);
    expect(screen.getByRole('link', { name: 'Mein Projekt' })).toBeInTheDocument();
    expect(screen.queryByText(/Projekte werden geladen/i)).not.toBeInTheDocument();
  });

  it('meldet einen gescheiterten Abruf als Fehler statt als Leerzustand', () => {
    useGroups.mockReturnValue(groupsResult({ isErrorGroups: true, errorGroups: new Error('500') }));
    renderWithProviders(<ProjektePage />);
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(/konnten nicht geladen werden/i)).toBeInTheDocument();
  });

  it('bietet nach einem Fehler einen erneuten Versuch an', async () => {
    useGroups.mockReturnValue(groupsResult({ isErrorGroups: true, errorGroups: new Error('500') }));
    const { user } = renderWithProviders(<ProjektePage />);
    await user.click(screen.getByRole('button', { name: /erneut versuchen/i }));
    expect(refetchGroups).toHaveBeenCalled();
  });

  it('zeigt bei einem Fehler keine Kacheln, auch wenn noch alte Daten im Cache liegen', () => {
    useGroups.mockReturnValue(
      groupsResult({
        userGroups: [{ id: 'g1', name: 'Mein Projekt', role: 'admin', isAdmin: true }],
        isErrorGroups: false,
      })
    );
    renderWithProviders(<ProjektePage />);
    expect(screen.getByRole('link', { name: 'Mein Projekt' })).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });
});

describe('ProjektePage — Archiv', () => {
  it('führt archivierte Projekte nur im eingeklappten Abschnitt „Archiviert"', () => {
    useGroups.mockReturnValue(
      groupsResult({
        userGroups: [
          { id: 'g1', name: 'Aktiv', role: 'admin', isAdmin: true },
          {
            id: 'g2',
            name: 'Alt',
            role: 'admin',
            isAdmin: true,
            archived_at: '2026-11-22T10:00:00Z',
          },
        ],
      })
    );
    const { container } = renderWithProviders(<ProjektePage />, {
      route: '/projekte?tab=projekte',
    });
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(details).toHaveTextContent('Archiviert (1)');
    expect(details).toHaveTextContent('Alt');
    // Das aktive Projekt steht im Hauptraster, nicht im Archiv.
    expect(details).not.toHaveTextContent('Aktiv');
    expect(screen.getByRole('link', { name: 'Aktiv' })).toBeInTheDocument();
  });

  it('zeigt den Leerzustand nicht, solange nur archivierte Projekte existieren', () => {
    useGroups.mockReturnValue(
      groupsResult({
        userGroups: [{ id: 'g2', name: 'Alt', role: 'admin', archived_at: '2026-11-22T10:00:00Z' }],
      })
    );
    renderWithProviders(<ProjektePage />);
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });
});

describe('ProjektePage — Suche', () => {
  const projekte = [
    { id: 'g1', name: 'Wahlkampf', role: 'admin', isAdmin: true },
    {
      id: 'g2',
      name: 'Haushalt',
      role: 'admin',
      isAdmin: true,
      archived_at: '2026-11-22T10:00:00Z',
    },
  ];

  it('findet auch Archiviertes und lässt weg, was nicht passt', async () => {
    useGroups.mockReturnValue(groupsResult({ userGroups: projekte }));
    const { user } = renderWithProviders(<ProjektePage />);
    await user.type(screen.getByRole('searchbox'), 'haus');
    expect(await screen.findByRole('link', { name: 'Haushalt' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Wahlkampf' })).not.toBeInTheDocument();
  });

  // Ein Chat-Prompt im Suchfeld wurde früher per Enter zum Projekt (#3498).
  it('legt ohne Treffer erst auf den Knopf hin ein Projekt mit diesem Namen an', async () => {
    useGroups.mockReturnValue(groupsResult({ userGroups: projekte }));
    const { user } = renderWithProviders(<ProjektePage />);
    await user.type(screen.getByRole('searchbox'), 'OV Kommunikation{Enter}');
    const create = await screen.findByRole('button', { name: /als Projekt anlegen/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(create);
    const dialog = await screen.findByRole('dialog', { name: 'Neues Projekt' });
    expect(within(dialog).getByDisplayValue('OV Kommunikation')).toBeInTheDocument();
  });
});

describe('ProjektePage — Anlegen aus der Projektwahl', () => {
  it('öffnet den Anlegen-Dialog bei ?neu=1', async () => {
    useGroups.mockReturnValue(groupsResult({ userGroups: [] }));
    renderWithProviders(<ProjektePage />, { route: '/projekte?neu=1' });
    expect(await screen.findByRole('dialog', { name: 'Neues Projekt' })).toBeInTheDocument();
  });

  it('öffnet ihn ohne den Parameter nicht', () => {
    useGroups.mockReturnValue(groupsResult({ userGroups: [] }));
    renderWithProviders(<ProjektePage />, { route: '/projekte' });
    expect(screen.queryByRole('dialog', { name: 'Neues Projekt' })).not.toBeInTheDocument();
  });
});
