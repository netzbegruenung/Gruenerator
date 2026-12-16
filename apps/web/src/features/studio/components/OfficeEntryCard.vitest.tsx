import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders, screen } from '../../../test-utils';

import { OfficeEntryCard } from './OfficeEntryCard';

import type { OfficeEntry } from '../../media-library/hooks/useMediathek';

vi.mock('@gruenerator/docs', () => ({
  useDocsAdapter: () => ({ navigateToDocument: vi.fn() }),
}));

const entry = (over: Partial<OfficeEntry>): OfficeEntry => ({
  kind: 'office',
  id: 'd-1',
  title: 'Antrag',
  updated_at: '2026-12-01T10:00:00.000Z',
  document_subtype: 'docs',
  content: '<p>Text</p>',
  creator_name: '',
  access_type: 'owner',
  group_shares: [],
  ...over,
});

const handlers = () => ({
  onDelete: vi.fn(),
  onRename: vi.fn(),
  onShare: vi.fn(),
  onDownload: vi.fn(),
  onDuplicateBoard: vi.fn(),
});

describe('OfficeEntryCard menu', () => {
  it('downloads an own text document as Word or PDF and can trash it', async () => {
    const h = handlers();
    const { user } = renderWithProviders(<OfficeEntryCard entry={entry({})} {...h} />);

    await user.click(screen.getByRole('button', { name: 'Dokumentoptionen' }));
    expect(screen.getByRole('menuitem', { name: 'Öffnen' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'In den Papierkorb' })).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Als PDF herunterladen' }));
    expect(h.onDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'd-1' }), 'pdf');
  });

  it('offers no download for a sheet and no trash for a shared document', async () => {
    const h = handlers();
    const { user } = renderWithProviders(
      <OfficeEntryCard entry={entry({ document_subtype: 'sheets', access_type: 'group' })} {...h} />
    );

    await user.click(screen.getByRole('button', { name: 'Dokumentoptionen' }));
    expect(screen.queryByRole('menuitem', { name: /herunterladen/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'In den Papierkorb' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Teilen' })).toBeTruthy();
  });

  it('duplicates a board', async () => {
    const h = handlers();
    const { user } = renderWithProviders(
      <OfficeEntryCard
        entry={entry({ id: 'b-1', document_subtype: 'boards', content: '' })}
        {...h}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Boardoptionen' }));
    await user.click(screen.getByRole('menuitem', { name: 'Duplizieren' }));
    expect(h.onDuplicateBoard).toHaveBeenCalledWith(expect.objectContaining({ id: 'b-1' }));
  });
});
