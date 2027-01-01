import {
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { friendGlance } from './friendSettingsText.js';

type Groala = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

const shared = {
  proactive: true,
  email: false,
  tone: 'locker' as const,
  readBoards: true,
  readCalendar: true,
  cloudFolders: [],
  connectorId: null,
  pausedReason: null,
};
const groala: Groala = {
  ...shared,
  friendId: 'assistenz',
  weekdays: [1, 2, 3, 4, 5],
  runHour: 7,
  push: true,
  lagebild: true,
  partyNews: true,
  recap: true,
};
const soli: SocialFriendSettingsResponse = {
  ...shared,
  runHour: null,
  sharepic: true,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram'],
  postsFor: null,
  account: null,
};

describe('friendGlance', () => {
  it('fasst Groalas Bereiche zusammen', () => {
    expect(friendGlance(groala)).toEqual({
      when: 'Mo–Fr, ab 7 Uhr',
      what: 'Alles',
      delivery: 'Locker · Push',
    });
    expect(friendGlance({ ...groala, runHour: null, weekdays: [0, 1, 2, 3, 4, 5, 6] }).when).toBe(
      'täglich, ab 7 Uhr'
    );
  });

  it('nennt höchstens zwei Inhalte beim Namen', () => {
    const what = (patch: Partial<Groala>) => friendGlance({ ...groala, ...patch }).what;
    expect(what({ lagebild: false })).toBe('Boards, Kalender +2');
    expect(what({ readBoards: false, readCalendar: false, lagebild: false })).toBe(
      'Grüne, Rückblick'
    );
    expect(
      what({
        readBoards: false,
        readCalendar: false,
        lagebild: false,
        partyNews: false,
        recap: false,
      })
    ).toBe('Nichts gewählt');
  });

  it('nennt ausgeschaltet nur den Ton', () => {
    expect(friendGlance({ ...groala, proactive: false, email: true }).delivery).toBe('Locker');
    expect(friendGlance({ ...soli, proactive: false }).delivery).toBe('Locker');
  });

  it('fasst Solis Bereiche zusammen', () => {
    expect(friendGlance(soli)).toEqual({
      when: 'Ab 8 Uhr',
      what: 'Aus deinen Rollen',
      delivery: 'Locker · Sharepic',
    });
    expect(friendGlance({ ...soli, account: '@gruene_hennef', email: true })).toMatchObject({
      what: '@gruene_hennef',
      delivery: 'Locker · Sharepic · Mail',
    });
    const project = {
      id: 'p',
      name: 'P',
      canEditDefaults: false,
      defaults: { postsFor: 'Ratsfraktion', account: null, landesverband: null },
    };
    expect(friendGlance({ ...soli, project }).what).toBe('Aus dem Projekt');
  });
});
