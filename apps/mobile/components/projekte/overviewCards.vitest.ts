import { describe, expect, it } from 'vitest';

import { overviewCards } from './overviewCards';

const base = {
  isSystem: false,
  isTeam: true,
  hasChats: false,
  hasLinks: true,
  order: null,
  hidden: null,
  main: null,
};

describe('overviewCards', () => {
  it('uses the defaults when the server sends none of the fields', () => {
    expect(overviewCards(base)).toEqual(['aktivitaet', 'wiederkehrend', 'links']);
  });

  it('follows the saved order', () => {
    const cards = overviewCards({
      ...base,
      order: ['links', 'wiederkehrend'],
      hidden: [],
      main: [],
    });
    expect(cards.indexOf('links')).toBeLessThan(cards.indexOf('wiederkehrend'));
  });

  it('drops hidden and unknown cards without failing', () => {
    const cards = overviewCards({
      ...base,
      hidden: ['wiederkehrend', 'zukunftskarte'],
      main: [],
    });
    expect(cards).not.toContain('wiederkehrend');
    expect(cards).toContain('links');
  });

  it('offers neither recurring tasks nor cloud in the system project', () => {
    const cards = overviewCards({ ...base, isSystem: true, isTeam: false, hidden: [], main: [] });
    expect(cards).not.toContain('wiederkehrend');
    expect(cards).not.toContain('cloud');
  });
});
