import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useHideOnScroll } from './useHideOnScroll';

function Page({ enabled = true }: { enabled?: boolean }) {
  const { hidden, onScroll } = useHideOnScroll(enabled);
  return (
    <div data-testid="page" data-hidden={hidden} onScroll={onScroll}>
      Text
    </div>
  );
}

function setup(enabled?: boolean) {
  render(<Page enabled={enabled} />);
  const page = screen.getByTestId('page');
  Object.defineProperty(page, 'scrollHeight', { value: 2000 });
  Object.defineProperty(page, 'clientHeight', { value: 600 });
  return {
    scrollTo: (top: number) => {
      page.scrollTop = top;
      fireEvent.scroll(page);
      return page.dataset.hidden;
    },
  };
}

describe('useHideOnScroll', () => {
  it('hides on the way down and returns on the way up', () => {
    const { scrollTo } = setup();
    expect(scrollTo(30)).toBe('false');
    expect(scrollTo(200)).toBe('true');
    expect(scrollTo(195)).toBe('true');
    expect(scrollTo(180)).toBe('false');
    expect(scrollTo(300)).toBe('true');
    expect(scrollTo(10)).toBe('false');
  });

  it('adds up slow scrolling', () => {
    const { scrollTo } = setup();
    scrollTo(100);
    scrollTo(60);
    expect(scrollTo(66)).toBe('false');
    expect(scrollTo(73)).toBe('true');
  });

  it('does not take the bounce at the end for scrolling up', () => {
    const { scrollTo } = setup();
    expect(scrollTo(1440)).toBe('true');
    expect(scrollTo(1400)).toBe('true');
  });

  it('never hides where it is off', () => {
    expect(setup(false).scrollTo(500)).toBe('false');
  });
});
