/** The click on the design card, over real HTTP. The store keeps its claim semantics. */
import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PendingAction } from '../../agents/langgraph/ChatGraph/types.js';
import type { AddressInfo } from 'node:net';

const create = vi.hoisted(() => vi.fn());
vi.mock('../../services/sites/createFormatSite.js', () => ({ createFormatSite: create }));
// The chat tools' module graph is far heavier than the one line needed from it.
vi.mock('./agents/siteTools.js', () => ({ editorPath: (handle: string) => `/sites/${handle}` }));
vi.mock('../../utils/keycloak/index.js', () => ({
  createAuthenticatedRouter: () => express.Router(),
}));

const db = vi.hoisted(() => ({
  actions: new Map<string, unknown>(),
  claims: new Set<string>(),
}));
vi.mock('./services/pendingActionStore.js', () => ({
  pendingActionStore: {
    get: async (_t: string, id: string) => db.actions.get(id) ?? null,
    claim: async (_t: string, id: string) =>
      db.claims.has(id) ? false : (db.claims.add(id), true),
    releaseClaim: async (_t: string, id: string) => void db.claims.delete(id),
    delete: async (_t: string, id: string) => {
      db.actions.delete(id);
      db.claims.delete(id);
    },
    storeDecision: async () => {},
  },
}));
const thread = vi.hoisted(() => ({ createMessage: vi.fn(), recordConfirmActionDecision: vi.fn() }));
vi.mock('./services/threadPersistenceService.js', () => ({
  ...thread,
  touchThread: vi.fn(),
  getUser: (req: { user?: unknown }) => req.user,
}));

const { default: router } = await import('./confirmController.js');

const action: PendingAction = {
  actionId: 'a1',
  threadId: 't1',
  userId: 'u1',
  title: 'Design wählen',
  preview: '',
  createdAt: 0,
  type: 'create_site_form',
  payload: {
    subdomain: 'anna',
    groupId: null,
    proposal: {
      kind: 'card',
      designs: ['karte', 'bild'],
      page: { name: 'Anna' },
      suggestions: [
        {
          id: 's1',
          field: 'email',
          value: 'anna@example.org',
          origin: { kind: 'site', label: 'Anna' },
          preselected: false,
        },
      ],
    },
  },
};

async function confirm(body: Record<string, unknown>, userId = 'u1') {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { user: { id: userId } });
    next();
  });
  app.use('/api/chat/confirm', router);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const res = await fetch(`http://127.0.0.1:${port}/api/chat/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ threadId: 't1', actionId: 'a1', confirmed: true, ...body }),
  });
  const json = (await res.json()) as Record<string, unknown>;
  server.close();
  return { status: res.status, json };
}

const bild = { choice: { design: 'bild', suggestionIds: ['s1'] } };
const stillOpen = () => db.actions.has('a1') && !db.claims.has('a1');

beforeEach(() => {
  vi.clearAllMocks();
  db.actions.clear();
  db.claims.clear();
  db.actions.set('a1', structuredClone(action));
  create.mockResolvedValue({ ok: true, site: { subdomain: 'anna', site_title: 'Anna' } });
});

describe('POST /api/chat/confirm for a design card', () => {
  it('creates the chosen design with the ticked values and links the editor', async () => {
    const res = await confirm(bild);

    expect(res.status).toBe(200);
    expect(res.json['url']).toBe('/sites/anna');
    expect(create).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        format: { kind: 'card', design: 'bild' },
        page: expect.objectContaining({ email: 'anna@example.org' }),
      })
    );
    expect(thread.recordConfirmActionDecision).toHaveBeenCalledWith('t1', 'u1', 'a1', {
      status: 'confirmed',
      resultUrl: '/sites/anna',
    });
  });

  it.each([
    ['no choice', {}],
    ['a broken choice', { choice: { design: 'karte' } }],
    ['a design that was not offered', { choice: { design: 'plakat', suggestionIds: [] } }],
  ])('answers 400 for %s and keeps the card open', async (_what, body) => {
    const res = await confirm(body);

    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(stillOpen()).toBe(true);
  });

  it('creates once for two clicks at the same time', async () => {
    let finish!: (value: unknown) => void;
    create.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    const first = confirm(bild);
    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    const second = await confirm(bild);
    finish({ ok: true, site: { subdomain: 'anna', site_title: 'Anna' } });

    expect(second.status).toBe(409);
    expect((await first).status).toBe(200);
    expect(create).toHaveBeenCalledOnce();
  });

  it('does not create again for a click that read the card before the first one finished', async () => {
    const get = vi.spyOn(db.actions, 'get');
    // The first click has finished between this request's read and its claim.
    get.mockImplementationOnce(() => {
      db.actions.delete('a1');
      return action;
    });

    const res = await confirm(bild);
    get.mockRestore();

    expect(res.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['limit', 'not_entitled', 'forbidden'])(
    'says why and keeps the card open on %s',
    async (code) => {
      create.mockResolvedValue({ ok: false, code, message: 'Du hast schon drei Seiten' });

      const res = await confirm(bild);

      expect(res.status).toBe(409);
      expect(res.json['error']).toBe('Du hast schon drei Seiten');
      expect(stillOpen()).toBe(true);
    }
  );

  it('names the fields that are invalid and keeps the card open', async () => {
    create.mockResolvedValue({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'email', message: 'Ungültige E-Mail-Adresse' }],
    });

    const res = await confirm(bild);

    expect(res.status).toBe(409);
    expect(res.json['error']).toContain('Ungültige E-Mail-Adresse');
    expect(stillOpen()).toBe(true);
  });

  it('refuses another person', async () => {
    const res = await confirm(bild, 'u2');

    expect(res.status).toBe(403);
    expect(create).not.toHaveBeenCalled();
    expect(stillOpen()).toBe(true);
  });
});
