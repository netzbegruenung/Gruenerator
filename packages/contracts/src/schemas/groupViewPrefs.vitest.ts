import { describe, expect, it } from 'vitest';

import { setGroupViewPrefsBodySchema } from './groups';

describe('setGroupViewPrefsBodySchema', () => {
  it('drops unknown widget ids and duplicates instead of rejecting the update', () => {
    const parsed = setGroupViewPrefsBodySchema.parse({
      hiddenSidebarCards: ['cloud', 'zukunft', 'cloud'],
      widgetOrder: ['aktivitaet', 'zeitleiste'],
      mainWidgets: ['chats', 'gibtsnicht'],
    });
    expect(parsed).toEqual({
      hiddenSidebarCards: ['cloud'],
      widgetOrder: ['aktivitaet'],
      mainWidgets: ['chats'],
    });
  });

  it('still caps the list length', () => {
    const many = Array.from({ length: 21 }, () => 'cloud');
    expect(setGroupViewPrefsBodySchema.safeParse({ widgetOrder: many }).success).toBe(false);
  });
});
