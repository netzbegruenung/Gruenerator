import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { BoardInlineHeader } from './BoardInlineHeader';

const noop = () => {};

function renderHeader(readOnly: boolean) {
  return renderWithProviders(
    <BoardInlineHeader
      boardId="b1"
      title="Wahlkampf"
      isArchived={false}
      readOnly={readOnly}
      isConnected
      isSynced
      provider={null}
      onDelete={noop}
      onArchiveToggle={noop}
      onRename={noop}
      onOpenActivity={noop}
      onDuplicate={noop}
      onExport={noop}
      description=""
      onSaveDescription={noop}
    />
  );
}

async function titleMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Wahlkampf, Board-Menü' }));
  return screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());
}

describe('BoardInlineHeader', () => {
  it('offers a viewer only what needs read access', async () => {
    renderHeader(true);
    expect(screen.getByRole('button', { name: 'Aktivität anzeigen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Teilen' })).toBeNull();
    const items = await titleMenu();
    expect(items).toContain('Duplizieren');
    expect(items).toContain('Exportieren');
    expect(items).not.toContain('Umbenennen');
    expect(items).not.toContain('Beschreibung …');
    expect(items).not.toContain('Löschen');
  });

  it('gives editors every former setting in the title menu', async () => {
    renderHeader(false);
    expect(screen.getByRole('button', { name: 'Teilen' })).toBeTruthy();
    const items = await titleMenu();
    expect(items).toContain('Umbenennen');
    expect(items).toContain('Beschreibung …');
    expect(items).toContain('Duplizieren');
    expect(items).toContain('Exportieren');
    expect(items).toContain('Beobachten');
    expect(items).toContain('Löschen');
    expect(items).not.toContain('Expert*innenmodus');
  });

  it('has no axe violations', async () => {
    const { container } = renderHeader(false);
    expect(await axe(container)).toHaveNoViolations();
  });
});
