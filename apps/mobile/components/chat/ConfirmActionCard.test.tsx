/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import.
   babel-plugin-jest-hoist lifts the `jest.mock` call below above the other
   requires; only a `@jest/globals` require that already precedes it survives
   that move. Sorted alphabetically (after `@gruenerator/*`) the factory blows up
   with "Cannot read properties of undefined (reading 'jest')". */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { useConfirmActionStore } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { lightTheme } from '../../theme/colors';

import { ConfirmActionList } from './ConfirmActionCard';

import type { ConfirmActionData, ConfirmActionOutcome } from '@gruenerator/chat';
import { hostsOfType } from '../../test/hostElements';
import { confirmChatAction } from '../../../../packages/chat/src/lib/confirmAction';

// The card state lives in the shared store (one entry per actionId). The test
// runs the real store and replaces only the POST it calls; the whole package
// would pull the chat runtime into jest.
jest.mock('../../../../packages/chat/src/lib/confirmAction', () => ({
  confirmChatAction: jest.fn(),
}));
const mockRequestFriendVisitNow = jest.fn();
jest.mock('@gruenerator/chat', () => ({
  ...jest.requireActual<object>('../../../../packages/chat/src/stores/confirmActionStore'),
  requestFriendVisitNow: () => mockRequestFriendVisitNow(),
}));

const mockConfirm = confirmChatAction as jest.MockedFunction<typeof confirmChatAction>;

/**
 * The card is a small state machine over the outcome of one POST. The states are
 * mutually exclusive by construction, and the one that has bitten before is a
 * spinner rendering next to an error — so "loading" and "error" are asserted to
 * never coexist.
 */

const ACTION: ConfirmActionData = {
  actionId: 'a1',
  type: 'save_as_doc',
  title: 'Als Dokument speichern',
  description: 'Der Text wird in deinen Dokumenten abgelegt.',
  icon: 'document',
  metadata: [{ key: 'Titel', value: 'Kampagnenplan' }],
  confirmLabel: 'Speichern',
  cancelLabel: 'Abbrechen',
  threadId: 't1',
};

// Die Karte invalidiert nach einem bestätigten `create_group`/`join_group` die
// Projektliste und braucht dafür denselben QueryClient, den `app/_layout.tsx`
// um die App legt.
const renderCards = async (actions: ConfirmActionData[]) =>
  await render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmActionList actions={actions} theme={lightTheme} />
    </QueryClientProvider>
  );
const renderCard = async (action: ConfirmActionData = ACTION) => await renderCards([action]);

/**
 * Settle the confirmChatAction promise and let React commit the state it sets.
 *
 * Needed because `waitFor(() => expect(queryByText(…)).toBeNull())` — waiting for
 * something to *disappear* — does not reliably recover here: when the press's own
 * act scope happens to flush the promise, the first check passes and the test is
 * green; when it does not, the poll loop never observes the flip and the test
 * hangs until the timeout. That coin flip was the whole flakiness. Measured: one
 * flush is always enough, so the wait can be explicit and the assertion plain.
 */
const settle = () => act(async () => {});

/** Resolve the pending confirmChatAction call by hand, so "loading" is observable. */
const deferOutcome = (): { resolve: (outcome: ConfirmActionOutcome) => void } => {
  let resolve!: (outcome: ConfirmActionOutcome) => void;
  mockConfirm.mockReturnValueOnce(
    new Promise<ConfirmActionOutcome>((r) => {
      resolve = r;
    })
  );
  return { resolve };
};

beforeEach(() => {
  // clearAllMocks() does NOT drain the mockResolvedValueOnce queue. A test that
  // queues an outcome without consuming it would then hand that outcome to the
  // next test, and the failure would surface several tests later.
  jest.resetAllMocks();
  useConfirmActionStore.setState({ cards: {} });
});

describe('idle state', () => {
  it('renders the title, description, metadata and both labels', async () => {
    await renderCard();

    expect(screen.getByText('Als Dokument speichern')).toBeTruthy();
    expect(screen.getByText('Der Text wird in deinen Dokumenten abgelegt.')).toBeTruthy();
    expect(screen.getByText('Kampagnenplan')).toBeTruthy();
    expect(screen.getByText('Speichern')).toBeTruthy();
    expect(screen.getByText('Abbrechen')).toBeTruthy();
  });

  it('omits the description when there is none', async () => {
    await renderCard({ ...ACTION, description: '' });

    expect(screen.queryByText('Der Text wird in deinen Dokumenten abgelegt.')).toBeNull();
  });

  it('renders without a metadata row when metadata is empty', async () => {
    await renderCard({ ...ACTION, metadata: [] });

    expect(screen.queryByText('Kampagnenplan')).toBeNull();
    expect(screen.getByText('Als Dokument speichern')).toBeTruthy();
  });

  it.each([
    'save_as_doc',
    'modify_doc',
    'modify_board',
    'share_doc',
    'create_group',
    'join_group',
  ] as const)('renders every action type without a missing-icon crash: %s', async (type) => {
    await expect(renderCard({ ...ACTION, type })).resolves.not.toThrow();
  });
});

describe('confirming', () => {
  it('posts confirmed=true and shows the title as a badge', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: null });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));

    await settle();

    expect(screen.queryByText('Speichern')).toBeNull();
    expect(mockConfirm).toHaveBeenCalledWith(ACTION, true);
    expect(screen.getByText('Als Dokument speichern')).toBeTruthy();
  });

  it('offers "Dokument öffnen" only when the result URL resolves to a document', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/document/abc123' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));

    expect(await screen.findByText('Dokument öffnen')).toBeTruthy();
  });

  it('opens a project result in the projects screen', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/gruppen/42' });
    await renderCard({ ...ACTION, type: 'share_notebook' });

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(await screen.findByText('Projekt öffnen'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(focused)/projekte/[id]',
      params: { id: '42' },
    });
  });

  it('offers no link for a target that is neither native nor embeddable', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/settings/wolke' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));
    await settle();

    expect(screen.getByText('Als Dokument speichern')).toBeTruthy();
    expect(screen.queryByText('Öffnen')).toBeNull();
  });

  it('opens an embeddable path in the web viewer', async () => {
    mockConfirm.mockResolvedValueOnce({
      status: 'confirmed',
      url: '/notebooks/mein-notebook-a1b2c3',
    });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(await screen.findByText('Notebook öffnen'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/notebooks/mein-notebook-a1b2c3' },
    });
  });

  it('opens a created agent in the native agent detail', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/agents/mein-agent-a1b2c3' });
    await renderCard({ ...ACTION, type: 'create_user_agent' });

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(await screen.findByText('Agent öffnen'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(focused)/grueneratoren/agent/[slug]',
      params: { slug: 'mein-agent-a1b2c3' },
    });
  });

  it('labels the link per target', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/boards/b1' });
    await renderCard({ ...ACTION, type: 'modify_board' });

    await fireEvent.press(screen.getByText('Speichern'));

    expect(await screen.findByText('Board öffnen')).toBeTruthy();
  });

  it('navigates to the doc editor with the extracted id', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: '/office/abc123?tab=chat' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(await screen.findByText('Dokument öffnen'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/doc-editor',
      params: { id: 'abc123' },
    });
  });
});

describe('rejecting and expiry', () => {
  it('posts confirmed=false and shows "Abgebrochen"', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'rejected' });
    await renderCard();

    await fireEvent.press(screen.getByText('Abbrechen'));

    expect(await screen.findByText('Abgebrochen')).toBeTruthy();
    expect(mockConfirm).toHaveBeenCalledWith(ACTION, false);
  });

  it('shows "Aktion abgelaufen" when the backend reports expiry', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'expired' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));

    expect(await screen.findByText('Aktion abgelaufen')).toBeTruthy();
  });
});

describe('error state', () => {
  it('surfaces the backend message and offers a retry', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'error', message: 'Speichern fehlgeschlagen' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));

    expect(await screen.findByText('Speichern fehlgeschlagen')).toBeTruthy();
    expect(screen.getByText('Erneut versuchen')).toBeTruthy();
  });

  it('retry returns to idle and allows a second attempt', async () => {
    mockConfirm.mockResolvedValueOnce({ status: 'error', message: 'Netzwerkfehler' });
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(await screen.findByText('Erneut versuchen'));

    expect(screen.getByText('Speichern')).toBeTruthy();
    expect(screen.queryByText('Netzwerkfehler')).toBeNull();

    mockConfirm.mockResolvedValueOnce({ status: 'confirmed', url: null });
    await fireEvent.press(screen.getByText('Speichern'));

    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(2));
  });

  it('never shows a spinner and an error at the same time', async () => {
    const { resolve } = deferOutcome();
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));

    // Mid-flight: spinner is up, no error text yet.
    expect(hostsOfType('ActivityIndicator')).toHaveLength(1);
    expect(screen.queryByText('Netzwerkfehler')).toBeNull();

    resolve({ status: 'error', message: 'Netzwerkfehler' });

    // Settled: error is up, spinner is gone.
    expect(await screen.findByText('Netzwerkfehler')).toBeTruthy();
    expect(hostsOfType('ActivityIndicator')).toHaveLength(0);
  });
});

describe('double submission', () => {
  it('ignores further presses while the request is in flight', async () => {
    const { resolve } = deferOutcome();
    await renderCard();

    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(screen.getByText('Speichern'));
    await fireEvent.press(screen.getByText('Abbrechen'));

    expect(mockConfirm).toHaveBeenCalledTimes(1);

    resolve({ status: 'confirmed', url: null });
    await settle();

    expect(screen.queryByText('Speichern')).toBeNull();
  });
});

describe('several cards in one answer', () => {
  // Live 10.12.2026: 13 board cards proposed, only the last one was visible.
  const board = (n: number): ConfirmActionData => ({
    ...ACTION,
    actionId: `card-${n}`,
    type: 'modify_board',
    title: `Karte ${n}`,
  });

  it('renders every card and confirms all open ones in order', async () => {
    mockConfirm.mockResolvedValue({ status: 'confirmed', url: '/boards/b1' });
    await renderCards([board(1), board(2), board(3)]);

    expect(screen.getAllByText('Speichern')).toHaveLength(3);
    await fireEvent.press(screen.getByText('Alle bestätigen (3)'));
    await settle();

    expect(mockConfirm.mock.calls.map(([a, confirmed]) => [a.actionId, confirmed])).toEqual([
      ['card-1', true],
      ['card-2', true],
      ['card-3', true],
    ]);
    expect(screen.getAllByText('Board öffnen')).toHaveLength(3);
    expect(screen.queryByText(/Alle bestätigen/)).toBeNull();
  });

  it('shows no confirm-all button for a single card', async () => {
    await renderCards([board(1)]);
    expect(screen.queryByText(/Alle bestätigen/)).toBeNull();
  });
});

describe('eine bestätigte Änderung an einem Friend', () => {
  it('fragt ihn gleich nach seiner ersten Nachricht', async () => {
    useConfirmActionStore.setState({ cards: {} });
    mockRequestFriendVisitNow.mockClear();
    mockConfirm.mockResolvedValueOnce({ status: 'confirmed' } as ConfirmActionOutcome);
    await renderCard({ ...ACTION, actionId: 'a-friend', type: 'change_friend_settings' });
    await fireEvent.press(screen.getByText('Speichern'));
    await settle();
    expect(mockRequestFriendVisitNow).toHaveBeenCalledTimes(1);
  });
});

describe('eine Designkarte aus dem Web', () => {
  it('verweist aufs Web und lässt sich nur verwerfen', async () => {
    useConfirmActionStore.setState({ cards: {} });
    mockConfirm.mockReset().mockResolvedValueOnce({ status: 'rejected' } as ConfirmActionOutcome);
    await renderCard({
      ...ACTION,
      actionId: 'a-site',
      type: 'create_site_form',
      confirmLabel: 'Verwenden',
      cancelLabel: 'Verwerfen',
    });
    expect(screen.getByText('Öffne diesen Chat im Web, um ein Design zu wählen.')).toBeTruthy();
    expect(screen.queryByText('Verwenden')).toBeNull();
    await fireEvent.press(screen.getByText('Verwerfen'));
    await settle();
    expect(mockConfirm.mock.calls[0]?.[1]).toBe(false);
  });
});
