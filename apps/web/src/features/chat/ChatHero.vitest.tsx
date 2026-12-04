/** Der Hero auf /chat zeigt Begrüßung, Composer und den Schalter für temporäre Chats, keine Rezept-Pillen. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../workplace/components/ChatInner', () => ({
  default: () => <div data-testid="composer" />,
}));
vi.mock('../workplace/components/WorkplaceGreeting', () => ({ default: () => <h1>Hallo</h1> }));
vi.mock('../workplace/workplace-sunrise.css', () => ({}));
vi.mock('./TemporaryChat', () => ({
  TemporaryChatBanner: () => null,
  TemporaryChatToggle: () => <button type="button">Temporärer Chat</button>,
}));

const { default: ChatHero } = await import('./ChatHero');

describe('ChatHero', () => {
  it('renders the composer followed by the temporary chat toggle, without recipe starters', () => {
    render(<ChatHero />);

    const composer = screen.getByTestId('composer');
    const toggle = screen.getByRole('button', { name: 'Temporärer Chat' });
    expect(
      composer.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Rezepte' })).toBeNull();
  });
});
