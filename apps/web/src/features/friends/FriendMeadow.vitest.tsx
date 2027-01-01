import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FriendMeadow } from './FriendMeadow';

const figure = (on: { assistenz: boolean; social: boolean }) =>
  render(<FriendMeadow on={on} />).container.querySelector('img');

describe('FriendMeadow', () => {
  it('ist Schmuck', () => {
    const { container } = render(<FriendMeadow on={{ assistenz: true, social: true }} />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('zeigt nur, wer wach ist', () => {
    expect(figure({ assistenz: true, social: true })?.src).toContain('friends-feiern');
    expect(figure({ assistenz: true, social: false })?.src).toContain('groala-winkt');
    expect(figure({ assistenz: false, social: true })?.src).toContain('soli-pinsel');
    expect(figure({ assistenz: false, social: false })).toBeNull();
  });
});
