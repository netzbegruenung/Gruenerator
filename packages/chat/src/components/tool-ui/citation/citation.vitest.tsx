import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Citation } from './citation';

import type { SerializableCitation } from './schema';

function citation(over: Partial<SerializableCitation> = {}): SerializableCitation {
  return {
    id: 'c-1',
    href: 'https://example.org/quelle',
    title: 'Eine Quelle',
    snippet: 'Ein Auszug',
    ...over,
  };
}

describe('Citation', () => {
  it('renders the title and derives the domain from the href when none is given', () => {
    render(<Citation {...citation()} />);
    expect(screen.getByText('Eine Quelle')).toBeInTheDocument();
    expect(screen.getByText('example.org')).toBeInTheDocument();
  });

  it('uses the explicit domain over the href-derived one', () => {
    render(<Citation {...citation({ domain: 'custom.example' })} />);
    expect(screen.getByText('custom.example')).toBeInTheDocument();
  });

  it('calls onNavigate with the sanitized href in the default (card) variant', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<Citation {...citation()} onNavigate={onNavigate} />);
    await user.click(screen.getByRole('link'));
    expect(onNavigate).toHaveBeenCalledWith(
      'https://example.org/quelle',
      expect.objectContaining({ title: 'Eine Quelle' })
    );
  });

  it('renders no interactive link role when the href is unsafe (e.g. javascript:)', () => {
    render(<Citation {...citation({ href: 'javascript:alert(1)' })} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders a compact chip with the accessible name set to the title in "inline" variant', () => {
    render(<Citation {...citation()} variant="inline" />);
    expect(screen.getByRole('button', { name: 'Eine Quelle' })).toBeInTheDocument();
  });

  it('activates onNavigate from the inline chip on click', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<Citation {...citation()} variant="inline" onNavigate={onNavigate} />);
    await user.click(screen.getByRole('button', { name: 'Eine Quelle' }));
    expect(onNavigate).toHaveBeenCalled();
  });

  it('opens the inline preview on keyboard focus and closes it with Escape (WCAG 1.4.13)', async () => {
    const user = userEvent.setup();
    render(<Citation {...citation()} variant="inline" />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Eine Quelle' })).toHaveFocus();
    expect(await screen.findByText('Ein Auszug')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Ein Auszug')).not.toBeInTheDocument();
  });
});
