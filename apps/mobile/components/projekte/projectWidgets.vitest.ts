import { describe, expect, it } from 'vitest';

import { projectWidgetGroups } from './projectWidgets';

const all = {
  isSystem: false,
  hasTasks: true,
  hasChats: true,
  hasLinks: true,
  hasAustausch: true,
  hasRecurring: true,
};
const nothingSaved = { order: null, hidden: null, main: null };

describe('projectWidgetGroups', () => {
  it('uses the built-in layout when the server sends none of the fields', () => {
    expect(projectWidgetGroups(all, nothingSaved, null)).toEqual([
      ['workplace'],
      ['aktivitaet'],
      ['austausch', 'projektwissen'],
      ['aufgaben'],
      ['chats', 'links'],
    ]);
  });

  it('follows the layout of the person, without removed and unknown widgets', () => {
    expect(
      projectWidgetGroups(
        all,
        {
          order: ['chats', 'workplace', 'aktivitaet', 'cloud', 'zukunft'],
          hidden: ['aktivitaet'],
          main: ['chats', 'workplace', 'aktivitaet'],
        },
        { main: ['aktivitaet'], side: [] }
      )
    ).toEqual([['chats'], ['workplace'], ['projektwissen', 'cloud']]);
  });

  it('falls back to the default of the project', () => {
    expect(
      projectWidgetGroups(all, nothingSaved, { main: ['aktivitaet'], side: ['chats'] })
    ).toEqual([['aktivitaet'], ['projektwissen', 'chats']]);
  });
});
