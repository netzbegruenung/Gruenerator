import { friendsContract } from '@gruenerator/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { isInstanceAdmin, listFriendSummaries, markFriendOpened, runFriendProactive, visitFriends } =
  vi.hoisted(() => ({
    markFriendOpened: vi.fn(),
    visitFriends: vi.fn(),
    isInstanceAdmin: vi.fn(),
    runFriendProactive: vi.fn(),
    listFriendSummaries: vi.fn(),
  }));

vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));
vi.mock('../../services/friends/proactiveRun.js', () => ({ runFriendProactive }));
vi.mock('../../services/friends/friendLedger.js', () => ({ markFriendOpened }));
vi.mock('../../services/friends/friendVisit.js', () => ({ visitFriends }));
vi.mock('../../services/friends/friendThread.js', () => ({
  listFriendSummaries,
  ensureFriendThread: vi.fn(),
}));
vi.mock('../../utils/getAuthedUser.js', () => ({
  getAuthedUser: () => ({ id: 'u1', email: 'a@b.de' }),
}));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { FRIEND_ACCESS } from '../../services/friends/friendAccess.js';

import { friendsContractRouter } from './friendsContractRouter.js';

type Handler = (args: object) => Promise<{ status: number; body: unknown }>;
const handler = (name: string) =>
  friendsContractRouter[name as keyof typeof friendsContractRouter] as unknown as Handler;
const call = (name: string, query: object = {}) =>
  handler(name)({
    req: {},
    params: { friendId: 'social', platform: 'instagram' },
    body: {},
    query,
  });

const routes = Object.entries(friendsContract);
const friendRoutes = routes.filter(([, r]) => r.path.includes(':friendId')).map(([n]) => n);
const socialOnly = [
  'socialImportStatus',
  'socialImport',
  'deleteSocialImport',
  'insights',
  'sharepics',
  'sharepicTrends',
];
const listedIds = async (query: object) => {
  const res = await call('list', query);
  expect(res.status).toBe(200);
  return (res.body as { friends: { id: string }[] }).friends.map((f) => f.id);
};

const shipped = { ...FRIEND_ACCESS };

describe('Offen für alle, ohne Admin-Rechte', () => {
  beforeEach(() => {
    isInstanceAdmin.mockReset().mockResolvedValue(false);
    runFriendProactive.mockReset().mockResolvedValue({ outcome: 'silent', reason: null });
    listFriendSummaries
      .mockReset()
      .mockImplementation(async (_userId: string, ids: string[]) => ids.map((id) => ({ id })));
  });

  it('nennt beide Friends', async () => {
    expect(await listedIds({ known: 'social,assistenz' })).toEqual(['social', 'assistenz']);
  });

  it('hält das Tageslimit: `force` wirkt nur bei Admins', async () => {
    const run = handler('run');
    await run({ req: {}, params: { friendId: 'social' }, body: { force: true } });
    expect(runFriendProactive).toHaveBeenCalledWith('u1', 'social', { force: false });
  });

  it('behält die Auswertungen bei den Admins', async () => {
    for (const name of ['insights', 'sharepics', 'sharepicTrends']) {
      expect([name, (await call(name)).status]).toEqual([name, 403]);
    }
  });
});

describe('Zugang je Friend, auf die Admins beschränkt', () => {
  afterEach(() => {
    Object.assign(FRIEND_ACCESS, shipped);
  });
  beforeEach(() => {
    Object.assign(FRIEND_ACCESS, { social: 'admins', assistenz: 'admins' });
    isInstanceAdmin.mockReset().mockResolvedValue(false);
    listFriendSummaries
      .mockReset()
      .mockImplementation(async (_userId: string, ids: string[]) => ids.map((id) => ({ id })));
  });

  it('antwortet auf jeder Route mit :friendId mit 404 ohne Zugang', async () => {
    expect(friendRoutes.length).toBeGreaterThanOrEqual(6);
    for (const name of [...friendRoutes, ...socialOnly]) {
      const res = await call(name);
      expect([name, res.status]).toEqual([name, 404]);
      expect(res.body).toEqual({ message: 'Nicht gefunden.' });
    }
  });

  it('merkt sich das Öffnen nur mit Zugang', async () => {
    markFriendOpened.mockReset();
    expect((await call('opened')).status).toBe(404);
    expect(markFriendOpened).not.toHaveBeenCalled();
    isInstanceAdmin.mockResolvedValue(true);
    expect(await call('opened')).toEqual({ status: 200, body: { ok: true } });
    expect(markFriendOpened).toHaveBeenCalledWith('u1', 'social');
  });

  it('antwortet ohne known mit 404, wenn Soli gesperrt ist', async () => {
    expect((await call('list')).status).toBe(404);
    expect(listFriendSummaries).not.toHaveBeenCalled();
  });

  it('antwortet ohne known nur mit Soli', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    expect(await listedIds({})).toEqual(['social']);
  });

  it('antwortet mit known nur mit erlaubten Friends, sonst leer mit 200', async () => {
    expect(await listedIds({ known: 'social' })).toEqual([]);
    isInstanceAdmin.mockResolvedValue(true);
    expect(await listedIds({ known: 'social' })).toEqual(['social']);
  });

  it('ignoriert unbekannte Ids in known', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    expect(await listedIds({ known: 'social,zukunft' })).toEqual(['social']);
  });

  it('sagt beim Lauf von Hand, ob ein Turn läuft', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    runFriendProactive.mockResolvedValueOnce('deferred');
    expect(await call('run')).toEqual({
      status: 409,
      body: { message: 'Ich antworte dir gerade noch. Versuch es gleich noch einmal.' },
    });
  });

  it('nennt Groala nie ohne known', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    expect(await listedIds({})).toEqual(['social']);
    expect(await listedIds({ known: 'social,assistenz' })).toEqual(['social', 'assistenz']);
  });

  it('wartet beim Besuch auf den Lauf und gibt seinen Stand zurück', async () => {
    visitFriends.mockResolvedValueOnce('too_early');
    expect(await call('visit')).toEqual({ status: 200, body: { status: 'too_early' } });
    expect(visitFriends).toHaveBeenCalledWith({ id: 'u1', email: 'a@b.de' });
  });

  it('nimmt Projekt-Vorgaben nur für Soli an', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    const projectDefaults = handler('projectDefaults');
    expect(
      await projectDefaults({
        req: {},
        params: { friendId: 'assistenz' },
        body: { projectId: 'p1' },
      })
    ).toEqual({
      status: 400,
      body: { message: 'Projekt-Vorgaben gibt es nur für Soli.' },
    });
  });
});
