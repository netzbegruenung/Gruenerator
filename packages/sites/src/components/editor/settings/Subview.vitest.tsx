import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Subview } from './Subview';

const inPanel = (title: string, autoFocus = false) => (
  <div className="sidebar-panel__content">
    <Subview key={autoFocus ? 'field' : 'view'} title={title} onBack={vi.fn()}>
      <input aria-label="Name" ref={(el) => (autoFocus ? el?.focus() : undefined)} />
    </Subview>
  </div>
);

describe('Subview', () => {
  it('opens at its top', () => {
    const { container, rerender } = render(inPanel('Chatbot'));
    const scroller = container.querySelector('.sidebar-panel__content')!;
    scroller.scrollTop = 400;
    rerender(inPanel('Aussehen'));
    expect(scroller.scrollTop).toBe(0);
  });

  it('leaves the field it opened for in view', () => {
    const { container, rerender } = render(inPanel('Chatbot'));
    const scroller = container.querySelector('.sidebar-panel__content')!;
    scroller.scrollTop = 400;
    rerender(inPanel('Impressum', true));
    expect(document.activeElement?.tagName).toBe('INPUT');
    expect(scroller.scrollTop).toBe(400);
  });
});
