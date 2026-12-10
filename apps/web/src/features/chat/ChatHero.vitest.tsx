/** Der Hero auf /chat zeigt Begrüßung und Composer, den Schalter für temporäre Chats neben der Projektwahl, keine Rezept-Pillen. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../workplace/components/ChatInner', () => ({
  default: ({ besideProjectPicker }: { besideProjectPicker?: React.ReactNode }) => (
    <div data-testid="composer">
      <div data-testid="beside-project-picker">{besideProjectPicker}</div>
    </div>
  ),
}));
vi.mock('../workplace/components/WorkplaceGreeting', () => ({ default: () => <h1>Hallo</h1> }));
vi.mock('../workplace/workplace-sunrise.css', () => ({}));
vi.mock('./TemporaryChat', () => ({
  TemporaryChatBanner: () => null,
  TemporaryChatToggle: () => <button type="button">Temporärer Chat</button>,
}));

const { default: ChatHero } = await import('./ChatHero');

describe('ChatHero', () => {
  it('puts the temporary chat toggle beside the project picker, without recipe starters', () => {
    render(<ChatHero />);

    expect(
      within(screen.getByTestId('beside-project-picker')).getByRole('button', {
        name: 'Temporärer Chat',
      })
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Rezepte' })).toBeNull();
  });
});
