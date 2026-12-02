import { describe, expect, it, vi } from 'vitest';

import { kindFromSubtype, officeIconFor, pushOfficeItem, type OfficeItem } from './officeItem';

describe('pdf office items', () => {
  it('maps the pdf subtype to the pdf kind', () => {
    expect(kindFromSubtype('pdf')).toBe('pdf');
    expect(kindFromSubtype(undefined)).toBe('doc');
  });

  it('has its own icon', () => {
    expect(officeIconFor('pdf')).toBe('document');
  });

  it('opens in the web viewer at /office/<id>', () => {
    const push = vi.fn();
    const item: OfficeItem = { id: 'p1', title: 'Antrag', updatedAt: '', kind: 'pdf' };
    pushOfficeItem({ push } as unknown as Parameters<typeof pushOfficeItem>[0], item);
    expect(push).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/office/p1', title: 'Antrag' },
    });
  });
});
