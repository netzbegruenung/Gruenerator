import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../test-utils';

import { BoardInlineHeader } from './BoardInlineHeader';

import type { NativeEditorBarOptions } from '../../../hooks/useNativeEditorBar';

// The app draws the bar: capture what the page reports to it.
const reported: NativeEditorBarOptions[] = [];
vi.mock('../../../hooks/useNativeEditorBar', () => ({
  useNativeEditorBar: (options: NativeEditorBarOptions) => {
    reported.push(options);
    return true;
  },
  hasNativeEditorBar: () => true,
}));

const noop = () => {};

describe('BoardInlineHeader in the app', () => {
  it('reports the title menu flat, in web order, and keeps views, search and filter in a pill', () => {
    renderWithProviders(
      <BoardInlineHeader
        boardId="b1"
        title="Wahlkampf"
        isArchived={false}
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
        viewTools={<button type="button">Suche</button>}
        viewMenu={() => <span>Kanban</span>}
      />
    );

    const labels = reported.at(-1)?.actions?.map((a) => a.label);
    expect(labels).toEqual([
      'Duplizieren',
      'Beschreibung …',
      'Als Deck-JSON exportieren',
      'Als CSV exportieren',
      'Beobachten',
      'Aktivität anzeigen',
      'Favorit',
      'Archivieren',
      'Löschen',
    ]);
    expect(reported.at(-1)?.onShare).toBeTypeOf('function');
    expect(screen.queryByRole('button', { name: /Board-Menü/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Suche' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ansicht' })).toBeTruthy();
  });
});
