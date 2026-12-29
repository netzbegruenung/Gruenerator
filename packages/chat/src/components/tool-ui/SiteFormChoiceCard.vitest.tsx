/**
 * The design card of a link page or card: three designs with the person's own details, suggestions
 * to tick, and one click that creates the page without a model turn.
 */
import { Announcer } from '@gruenerator/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReadonlyModeContext } from '../../context/ReadonlyModeContext';
import { SiteFormPreviewContext } from '../../context/SiteFormPreviewContext';
import { normalizePersistedConfirmAction } from '../../lib/confirmAction';
import { useConfirmActionStore } from '../../stores/confirmActionStore';
import { axe } from '../../test-utils';

import { ConfirmActionList } from './ConfirmActionCard';

import type { ConfirmActionData } from '../../types/messageMetadata';
import type { SiteFormChoice, SiteFormProposal } from '@gruenerator/contracts';

const confirmChatAction = vi.hoisted(() => vi.fn());
vi.mock('../../lib/confirmAction', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  confirmChatAction,
}));

const PROPOSAL: SiteFormProposal = {
  kind: 'card',
  designs: ['karte', 'bild', 'plakat'],
  page: { name: 'Kim Beispiel' },
  suggestions: [
    {
      id: 's1',
      field: 'telefon',
      value: '0171 1234567',
      origin: { kind: 'site', label: 'Pressemitteilung Radweg', date: '2026-10-12' },
      preselected: true,
    },
    {
      id: 's2',
      field: 'email',
      value: 'kim@example.org',
      origin: { kind: 'chat', label: 'Entwurf Flyer' },
      preselected: false,
    },
  ],
};

function cardAction(extra: Partial<ConfirmActionData> = {}): ConfirmActionData {
  return {
    threadId: 't1',
    actionId: 'a1',
    type: 'create_site_form',
    title: 'Visitenkarte für Kim Beispiel',
    description: 'Noch ist nichts angelegt.',
    icon: 'layout-template',
    metadata: [],
    confirmLabel: 'Verwenden',
    cancelLabel: 'Verwerfen',
    siteForm: PROPOSAL,
    ...extra,
  };
}

function Preview({ choice }: { proposal: SiteFormProposal; choice: SiteFormChoice }) {
  return <div data-testid={`preview-${choice.design}`}>{choice.suggestionIds.join(',')}</div>;
}

function renderCards(
  actions: ConfirmActionData[],
  { preview = true, readonly = false }: { preview?: boolean; readonly?: boolean } = {}
) {
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ReadonlyModeContext.Provider value={readonly}>
        <SiteFormPreviewContext.Provider value={preview ? Preview : null}>
          <ConfirmActionList actions={actions} />
        </SiteFormPreviewContext.Provider>
      </ReadonlyModeContext.Provider>
    </QueryClientProvider>
  );
  return { user, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  useConfirmActionStore.setState({ cards: {} });
  confirmChatAction.mockResolvedValue({ status: 'confirmed', url: '/sites/kim-karte' });
});

describe('SiteFormChoiceCard', () => {
  it('offers three named designs with one button each', () => {
    renderCards([cardAction()]);
    for (const name of ['Karte', 'Bild', 'Plakat']) {
      expect(screen.getByRole('button', { name: `${name} verwenden` })).toBeInTheDocument();
    }
  });

  it('sends the chosen design with the ticked suggestions', async () => {
    const { user } = renderCards([cardAction()]);
    await user.click(screen.getByRole('button', { name: 'Bild verwenden' }));
    expect(confirmChatAction).toHaveBeenCalledWith(expect.anything(), true, {
      design: 'bild',
      suggestionIds: ['s1'],
    });
    expect(screen.getByRole('link', { name: /Im Editor öffnen/ })).toHaveAttribute(
      'href',
      '/sites/kim-karte'
    );
  });

  it('shows field, value and origin and ticks only what is preselected', async () => {
    const { user } = renderCards([cardAction()]);
    const [phone, mail] = screen.getAllByRole('checkbox');
    expect(phone).toBeChecked();
    expect(mail).not.toBeChecked();
    expect(screen.getByText('0171 1234567')).toBeInTheDocument();
    expect(screen.getByText('aus „Pressemitteilung Radweg“, 12. Oktober')).toBeInTheDocument();
    expect(screen.getByTestId('preview-karte')).toHaveTextContent('s1');

    await user.click(mail!);
    expect(screen.getByTestId('preview-karte')).toHaveTextContent('s1,s2');
    await user.click(phone!);
    expect(screen.getByTestId('preview-karte')).toHaveTextContent('s2');
  });

  it('groups the suggestions as real checkboxes in a fieldset', () => {
    renderCards([cardAction()]);
    const group = screen.getByRole('group');
    expect(group.tagName).toBe('FIELDSET');
    for (const box of within(group).getAllByRole('checkbox')) {
      expect(box).toHaveAttribute('type', 'checkbox');
    }
  });

  it('is neither counted nor confirmed by „Alle bestätigen"', async () => {
    const other = (actionId: string): ConfirmActionData => ({
      ...cardAction({ actionId, type: 'modify_board', confirmLabel: 'Hinzufügen' }),
      siteForm: undefined,
    });
    const { user } = renderCards([cardAction(), other('b1'), other('b2')]);
    await user.click(screen.getByRole('button', { name: 'Alle bestätigen (2)' }));
    expect(
      confirmChatAction.mock.calls.map((call) => (call[0] as ConfirmActionData).actionId)
    ).toEqual(['b1', 'b2']);
  });

  it('offers no collective button next to a single other card', () => {
    renderCards([
      cardAction(),
      { ...cardAction({ actionId: 'b1', type: 'modify_board' }), siteForm: undefined },
    ]);
    expect(screen.queryByRole('button', { name: /Alle bestätigen/ })).toBeNull();
  });

  it('dismisses the card', async () => {
    confirmChatAction.mockResolvedValue({ status: 'rejected' });
    const { user } = renderCards([cardAction()]);
    await user.click(screen.getByRole('button', { name: 'Verwerfen' }));
    expect(screen.getByText('Abgebrochen')).toBeInTheDocument();
  });

  it('keeps the card and the ticks after an error', async () => {
    confirmChatAction.mockResolvedValueOnce({
      status: 'error',
      message: 'Du hast schon fünf Seiten.',
    });
    render(<Announcer />);
    const { user } = renderCards([cardAction()]);
    await user.click(screen.getAllByRole('checkbox')[1]!);
    await user.click(screen.getByRole('button', { name: 'Karte verwenden' }));
    expect(screen.getByText('Du hast schon fünf Seiten.', { selector: 'p' })).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="assertive"]')).toHaveTextContent(
        'Du hast schon fünf Seiten.'
      )
    );
    expect(screen.getByRole('button', { name: 'Karte verwenden' })).toHaveFocus();
    expect(screen.getAllByRole('checkbox')[1]).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Karte verwenden' }));
    expect(screen.getByRole('link', { name: /Im Editor öffnen/ })).toBeInTheDocument();
  });

  it('keeps the focus on the button and ignores clicks while creating', async () => {
    confirmChatAction.mockReturnValueOnce(new Promise(() => {}));
    const { user } = renderCards([cardAction()]);
    const button = screen.getByRole('button', { name: 'Karte verwenden' });
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Verwerfen' }));
    expect(confirmChatAction).toHaveBeenCalledOnce();
  });

  it.each([
    ['open', null],
    ['confirmed', 'Im Editor öffnen'],
    ['rejected', 'Abgebrochen'],
    ['expired', 'Aktion abgelaufen'],
  ] as const)('restores a persisted %s card', (status, text) => {
    const card = normalizePersistedConfirmAction({
      ...cardAction(),
      status,
      ...(status === 'confirmed' ? { resultUrl: '/sites/kim-karte' } : {}),
    });
    renderCards([card!]);
    if (text === null) {
      expect(screen.getByRole('button', { name: 'Karte verwenden' })).toBeInTheDocument();
    } else {
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /verwenden/ })).toBeNull();
    }
  });

  it('drops only the card whose siteForm is broken', () => {
    expect(
      normalizePersistedConfirmAction({
        ...cardAction(),
        siteForm: { ...PROPOSAL, designs: ['kacheln'] },
      })
    ).toBeNull();
    expect(normalizePersistedConfirmAction({ ...cardAction(), siteForm: undefined })).toBeNull();
    expect(
      normalizePersistedConfirmAction({ ...cardAction(), type: 'modify_board' })
    ).not.toBeNull();
  });

  it('keeps names and buttons without a preview', () => {
    renderCards([cardAction()], { preview: false });
    expect(screen.queryByTestId('preview-karte')).toBeNull();
    expect(screen.getByText('Bild')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bild verwenden' })).toBeInTheDocument();
  });

  it('has no controls in a read-only chat', () => {
    renderCards([cardAction()], { readonly: true });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText('Wartet auf Bestätigung')).toBeInTheDocument();
  });

  it('has no accessibility findings', async () => {
    const { container } = renderCards([cardAction()]);
    expect(await axe(container)).toHaveNoViolations();
  });
});
