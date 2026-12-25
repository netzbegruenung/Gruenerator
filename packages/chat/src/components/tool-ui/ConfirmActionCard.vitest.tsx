/**
 * Ein im Chat bestätigtes Projekt existiert sofort — die Projektliste weiss es
 * nur nicht. `useUserGroups` hält seine Antwort 2 Minuten für frisch
 * (`staleTime`), und der Bestätigungs-POST läuft an React Query vorbei (ein
 * blankes `fetch` in `confirmChatAction`). `/projekte` und die Sidebar zeigten
 * das neue Projekt deshalb bis zu zwei Minuten lang nicht — aus Sicht der
 * Person ist es nicht angelegt worden.
 *
 * Invalidiert wird nur, was die eigene Mitgliedschaftsliste ändert: anlegen und
 * beitreten. Etwas IN eine Gruppe zu teilen ändert sie nicht.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReadonlyModeContext } from '../../context/ReadonlyModeContext';
import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { useConfirmActionStore } from '../../stores/confirmActionStore';

import { ConfirmActionList } from './ConfirmActionCard';

import type { ConfirmActionData, ConfirmActionType } from '../../types/messageMetadata';

const confirmChatAction = vi.hoisted(() => vi.fn());
vi.mock('../../lib/confirmAction', () => ({ confirmChatAction }));

function actionOf(type: ConfirmActionType, actionId = 'a1'): ConfirmActionData {
  return {
    threadId: 't1',
    actionId,
    type,
    title: 'Projekt „Klima-AG" anlegen',
    description: 'Legt ein persönliches Projekt an.',
    icon: 'users',
    metadata: [],
    confirmLabel: 'Anlegen',
    cancelLabel: 'Abbrechen',
  };
}

function renderCards(actions: ConfirmActionData[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  // Die Schlüssel mitschreiben, statt den Spy auszuwerten: `mock.calls` ist
  // untypisiert, und die Attrappe verhindert nebenbei einen echten Abruf.
  const invalidatedKeys: string[] = [];
  vi.spyOn(queryClient, 'invalidateQueries').mockImplementation((filters) => {
    invalidatedKeys.push(JSON.stringify(filters?.queryKey));
    return Promise.resolve();
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <ConfirmActionList actions={actions} />
    </QueryClientProvider>
  );
  return { invalidatedKeys, user };
}

function renderCard(type: ConfirmActionType) {
  return renderCards([actionOf(type)]);
}

const USER_GROUPS_KEY = JSON.stringify(['userGroups']);

beforeEach(() => {
  vi.clearAllMocks();
  useConfirmActionStore.setState({ cards: {} });
  confirmChatAction.mockResolvedValue({ status: 'confirmed', url: '/gruppen/klima-ag-abc234' });
});

describe('ConfirmActionCard — Projektliste nach dem Bestätigen', () => {
  it('lädt die Projektliste neu, wenn ein Projekt angelegt wurde', async () => {
    const { invalidatedKeys, user } = renderCard('create_group');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(invalidatedKeys).toContain(USER_GROUPS_KEY);
  });

  it('lädt die Projektliste neu, wenn einer Gruppe beigetreten wurde', async () => {
    const { invalidatedKeys, user } = renderCard('join_group');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(invalidatedKeys).toContain(USER_GROUPS_KEY);
  });

  it('lässt die Projektliste in Ruhe, wenn nur ein Dokument gespeichert wurde', async () => {
    const { invalidatedKeys, user } = renderCard('save_as_doc');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(invalidatedKeys).not.toContain(USER_GROUPS_KEY);
  });

  it('lädt nichts neu, wenn die Aktion abgelehnt wurde', async () => {
    confirmChatAction.mockResolvedValue({ status: 'rejected' });
    const { invalidatedKeys, user } = renderCard('create_group');
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(invalidatedKeys).not.toContain(USER_GROUPS_KEY);
  });
});

describe('ConfirmActionCard — Markierung nach einer Textänderung', () => {
  it('bittet das Panel, die geänderten Stellen zu markieren', async () => {
    useArtifactLiveStore.getState().clearHighlightRequest();
    // A panel with that document is open: only then is the request kept.
    useArtifactLiveStore.setState({ panelMounted: true, panelDocumentId: 'd1' });
    confirmChatAction.mockResolvedValue({
      status: 'confirmed',
      url: '/document/d1',
      appliedPassages: ['Er wächst stark.'],
    });
    const { user } = renderCard('edit_doc_text');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(useArtifactLiveStore.getState().highlightRequest).toMatchObject({
      documentId: 'd1',
      passages: ['Er wächst stark.'],
    });
    useArtifactLiveStore.setState({ panelMounted: false, panelDocumentId: null });
  });

  it('markiert nichts ohne geänderte Stellen', async () => {
    useArtifactLiveStore.getState().clearHighlightRequest();
    const { user } = renderCard('save_as_doc');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(useArtifactLiveStore.getState().highlightRequest).toBeNull();
  });
});

describe('ConfirmActionList — mehrere Karten einer Antwort', () => {
  // Live 10.12.2026: 13 Board-Karten vorgeschlagen, nur die letzte war zu sehen.
  const board = (n: number): ConfirmActionData => ({
    ...actionOf('modify_board', `card-${n}`),
    title: `Karte ${n}`,
    confirmLabel: 'Hinzufügen',
  });

  it('zeigt jede Karte und bietet „Alle bestätigen" an', () => {
    renderCards([board(1), board(2), board(3)]);
    expect(screen.getAllByRole('button', { name: 'Hinzufügen' })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Alle bestätigen (3)' })).toBeTruthy();
  });

  it('bestätigt alle offenen Karten nacheinander und lässt entschiedene aus', async () => {
    confirmChatAction.mockImplementation(async (_action: ConfirmActionData, confirmed: boolean) =>
      confirmed ? { status: 'confirmed', url: '/boards/b1' } : { status: 'rejected' }
    );
    const { user } = renderCards([board(1), board(2), board(3)]);
    await user.click(screen.getAllByRole('button', { name: 'Abbrechen' })[0]);
    await user.click(screen.getByRole('button', { name: 'Alle bestätigen (2)' }));
    const calls = confirmChatAction.mock.calls as Array<[ConfirmActionData, boolean]>;
    expect(calls.map(([action, confirmed]) => [action.actionId, confirmed])).toEqual([
      ['card-1', false],
      ['card-2', true],
      ['card-3', true],
    ]);
    expect(screen.getAllByRole('link', { name: /Board öffnen/ })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Alle bestätigen/ })).toBeNull();
  });

  it('zeigt bei einer einzelnen Karte keinen Sammelknopf', () => {
    renderCards([board(1)]);
    expect(screen.queryByRole('button', { name: /Alle bestätigen/ })).toBeNull();
  });
});

describe('ConfirmActionList — geteilter Chat (nur lesen)', () => {
  function renderReadonly(actions: ConfirmActionData[]) {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ReadonlyModeContext.Provider value={true}>
          <ConfirmActionList actions={actions} />
        </ReadonlyModeContext.Provider>
      </QueryClientProvider>
    );
  }

  it('shows the decision state but no action buttons in a readonly thread', () => {
    renderReadonly([actionOf('modify_board', 'r1'), actionOf('modify_board', 'r2')]);
    expect(screen.queryByRole('button', { name: 'Anlegen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Abbrechen' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Alle bestätigen/ })).toBeNull();
    expect(screen.getAllByText('Projekt „Klima-AG" anlegen')).toHaveLength(2);
    expect(screen.getAllByText('Wartet auf Bestätigung')).toHaveLength(2);
  });

  it('keeps showing a decided card in a readonly thread', () => {
    useConfirmActionStore.setState({ cards: { r1: { status: 'rejected' } } });
    renderReadonly([actionOf('modify_board', 'r1')]);
    expect(screen.getByText('Abgebrochen')).toBeTruthy();
  });
});

describe('ConfirmActionCard — persistierter Stand nach einem Reload (#6838)', () => {
  const persisted = (
    status: ConfirmActionData['status'],
    extra: Partial<ConfirmActionData> = {}
  ): ConfirmActionData => ({
    ...actionOf('save_as_doc'),
    status,
    ...extra,
  });

  it('zeigt die bestätigte Pille mit Ergebnis-Link statt der Knöpfe', () => {
    renderCards([persisted('confirmed', { resultUrl: '/document/doc-1' })]);
    expect(screen.getByRole('link', { name: /Dokument öffnen/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Anlegen' })).toBeNull();
  });

  it('zeigt „Aktion abgelaufen" bei einer abgelaufenen Karte', () => {
    renderCards([persisted('expired')]);
    expect(screen.getByText('Aktion abgelaufen')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Anlegen' })).toBeNull();
  });

  it('zeigt „Abgebrochen" bei einer abgelehnten Karte', () => {
    renderCards([persisted('rejected')]);
    expect(screen.getByText('Abgebrochen')).toBeTruthy();
  });

  it('lässt eine offene persistierte Karte entscheidbar und der Store hat Vorrang', async () => {
    const { user } = renderCards([persisted('open')]);
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(confirmChatAction).toHaveBeenCalled();
    // Nach der Live-Entscheidung zeigt die Pille aus dem Store, nicht mehr die Knöpfe.
    expect(screen.getByRole('link', { name: /Dokument öffnen/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Anlegen' })).toBeNull();
  });

  it('zählt nur offene Karten für „Alle bestätigen"', () => {
    renderCards([
      persisted('open', { actionId: 'a1' }),
      persisted('confirmed', { actionId: 'a2', resultUrl: '/document/doc-2' }),
      persisted('expired', { actionId: 'a3' }),
    ]);
    expect(screen.queryByRole('button', { name: /Alle bestätigen/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Anlegen' })).toHaveLength(1);
  });
});
