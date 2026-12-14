import { describe, expect, it, vi } from 'vitest';

import { OfficeSection } from './OfficeSection';

import { axe, renderWithProviders, screen, userEvent } from '@/test-utils';

const create = vi.hoisted(() => ({
  createBlankDocument: vi.fn(),
  createBlankSheet: vi.fn(),
  createBlankPresentation: vi.fn(),
  createBlankBoard: vi.fn(),
}));

vi.mock('../../docs/useOfficeCreate', () => ({ useOfficeCreate: () => create }));

describe('OfficeSection', () => {
  it('shows one card per Office kind under „Dein Office" and passes axe', async () => {
    const { container } = renderWithProviders(<OfficeSection />);
    expect(screen.getByRole('region', { name: 'Dein Office' })).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Dokumente', 'Tabellen', 'Präsentationen', 'Boards']);
    expect(screen.getByRole('link', { name: 'Zum Workplace' })).toHaveAttribute(
      'href',
      '/workplace'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('creates the kind of its card', async () => {
    renderWithProviders(<OfficeSection />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Neues Dokument' }));
    await user.click(screen.getByRole('button', { name: 'Neue Tabelle' }));
    await user.click(screen.getByRole('button', { name: 'Neue Präsentation' }));
    await user.click(screen.getByRole('button', { name: 'Neues Board' }));
    expect(create.createBlankDocument).toHaveBeenCalledTimes(1);
    expect(create.createBlankSheet).toHaveBeenCalledTimes(1);
    expect(create.createBlankPresentation).toHaveBeenCalledTimes(1);
    // A Kanban board: the card passes no board type.
    expect(create.createBlankBoard).toHaveBeenCalledWith();
  });
});
