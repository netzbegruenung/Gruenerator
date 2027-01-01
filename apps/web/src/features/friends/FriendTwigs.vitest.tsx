import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FriendSideTwig, FriendTwigs } from './FriendTwigs';

describe('FriendTwigs', () => {
  it('ist Schmuck: ohne Namen, Text und Bedienung', () => {
    const { container } = render(<FriendTwigs />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.textContent).toBe('');
    expect(container.querySelector('a, button, [tabindex], title')).toBeNull();
  });

  it('wächst an allen Rändern: oben, links, rechts und unten', () => {
    const { container } = render(
      <>
        <FriendTwigs />
        <FriendSideTwig side="links" />
        <FriendSideTwig side="rechts" />
      </>
    );
    const places = [...container.querySelectorAll('[data-place]')].map((el) =>
      el.getAttribute('data-place')
    );
    expect(places).toEqual(['oben', 'unten-links', 'links', 'rechts']);
    expect(container.querySelectorAll('path').length).toBeGreaterThan(places.length);
  });
});
