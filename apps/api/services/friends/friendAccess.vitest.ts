import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isInstanceAdmin } = vi.hoisted(() => ({ isInstanceAdmin: vi.fn() }));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));

import { friendsListQuerySchema, parseKnownFriends } from '@gruenerator/contracts';

import { accessibleFriends, canUseFriend, FRIEND_ACCESS } from './friendAccess.js';

describe('friendAccess', () => {
  beforeEach(() => isInstanceAdmin.mockReset());

  it('hält Soli bei den Instanz-Admins', () => {
    expect(FRIEND_ACCESS.social).toBe('admins');
  });

  it('fragt für einen Admin-Friend nach Admin-Rechten', async () => {
    isInstanceAdmin.mockResolvedValue(false);
    expect(await canUseFriend({ id: 'u1', email: 'a@b.de' }, 'social')).toBe(false);
    expect(isInstanceAdmin).toHaveBeenCalledWith('u1', 'a@b.de');
    isInstanceAdmin.mockResolvedValue(true);
    expect(await canUseFriend({ id: 'u1' }, 'social')).toBe(true);
  });

  it('behält von den gefragten nur die erlaubten', async () => {
    isInstanceAdmin.mockResolvedValue(false);
    expect(await accessibleFriends({ id: 'u1' }, ['social'])).toEqual([]);
    isInstanceAdmin.mockResolvedValue(true);
    expect(await accessibleFriends({ id: 'u1' }, ['social'])).toEqual(['social']);
  });
});

describe('parseKnownFriends', () => {
  it('liest die Komma-Liste und lässt Unbekanntes weg', () => {
    const { known } = friendsListQuerySchema.parse({ known: 'social,zukunft, social' });
    expect(parseKnownFriends(known)).toEqual(['social']);
  });

  it('unterscheidet „nicht angegeben“ von „nichts Bekanntes“', () => {
    expect(parseKnownFriends(friendsListQuerySchema.parse({}).known)).toBeNull();
    expect(parseKnownFriends('zukunft')).toEqual([]);
  });
});
