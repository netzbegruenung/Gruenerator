import { fireEvent, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { ColumnTabs } from './ColumnTabs';

const columns = [
  { id: 'todo', name: 'Zu erledigen', count: 6 },
  { id: 'done', name: 'Erledigt', count: 2 },
];

/** Two columns of one screen (300px) each; jsdom has no layout of its own. */
function Board() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <>
      <ColumnTabs columns={columns} scrollerRef={ref} />
      <div ref={ref} data-testid="scroller">
        {columns.map((c, i) => (
          <div
            key={c.id}
            data-kanban-column={c.id}
            ref={(el) => {
              if (!el) return;
              Object.defineProperty(el, 'offsetLeft', { value: i * 300, configurable: true });
              Object.defineProperty(el, 'offsetWidth', { value: 300, configurable: true });
            }}
          />
        ))}
      </div>
    </>
  );
}

const tab = (name: RegExp) => screen.getByRole('button', { name, hidden: true });

describe('ColumnTabs', () => {
  it('starts on the first column and has no axe violations', async () => {
    const { container } = renderWithProviders(<Board />);
    expect(tab(/Zu erledigen/)).toHaveAttribute('aria-pressed', 'true');
    expect(tab(/Erledigt/)).toHaveAttribute('aria-pressed', 'false');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('scrolls the board to the chosen column', () => {
    renderWithProviders(<Board />);
    const scrollTo = vi.fn();
    screen.getByTestId('scroller').scrollTo = scrollTo;
    fireEvent.click(tab(/Erledigt/));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });

  it('follows a swipe', () => {
    renderWithProviders(<Board />);
    const scroller = screen.getByTestId('scroller');
    Object.defineProperty(scroller, 'clientWidth', { value: 300 });
    scroller.scrollLeft = 300;
    fireEvent.scroll(scroller);
    expect(tab(/Erledigt/)).toHaveAttribute('aria-pressed', 'true');
  });
});
