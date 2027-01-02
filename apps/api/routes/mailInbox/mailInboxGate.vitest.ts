/**
 * The guards in front of the whole `/api/mail-inbox` prefix, as routes.ts mounts
 * them: config, then instance admin while the code gate holds, then early access.
 */
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import express, { type RequestHandler } from 'express';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env['DISABLE_RATE_LIMITS'] = 'true';
  return { configured: true, isAdmin: false, hasEarlyAccess: true };
});

vi.mock('../../middleware/authMiddleware.js', async (importOriginal) => {
  const actual = await importOriginal<{ default: object }>();
  const requireAuth: RequestHandler = (req, _res, next) => {
    req.user = { id: '11111111-1111-4111-8111-111111111111' } as typeof req.user;
    next();
  };
  return { ...actual, requireAuth, default: { ...actual.default, requireAuth } };
});
vi.mock('../../utils/adminAuthz.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireInstanceAdmin: async () => state.isAdmin,
}));
// `true` is what the stage „all“ would answer for everybody.
vi.mock('../../services/earlyAccess/earlyAccess.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireEarlyAccess: (): RequestHandler => (_req, res, next) => {
    if (state.hasEarlyAccess) next();
    else res.status(403).json({ error: 'early access' });
  },
}));
vi.mock('../../services/mailInbox/config.js', () => ({
  mailInboxConfig: () => (state.configured ? { domain: 'mail.example.org' } : null),
}));
vi.mock('../../services/mailInbox/messages.js', () => ({
  listMessages: async () => ({ messages: [], nextBefore: null }),
  getMessage: async () => null,
  trashMessage: async () => false,
  attachmentForDownload: async () => null,
}));

const { setupRoutes } = await import('../../routes.js');

const LIST = '/api/mail-inbox/messages';
const DOWNLOAD = '/api/mail-inbox/attachments/22222222-2222-4222-8222-222222222222';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  await setupRoutes(app);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 240_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  Object.assign(state, { configured: true, isAdmin: false, hasEarlyAccess: true });
});

const status = async (url: string) => (await fetch(`${baseUrl}${url}`)).status;

it('refuses a non-admin on a contract route and on the download, whatever the stage', async () => {
  expect(await status(LIST)).toBe(403);
  expect(await status(DOWNLOAD)).toBe(403);
});

it('lets an admin through', async () => {
  state.isAdmin = true;
  expect(await status(LIST)).toBe(200);
  // Past the guards: the attachment does not exist.
  expect(await status(DOWNLOAD)).toBe(404);
});

it('refuses without early access', async () => {
  Object.assign(state, { isAdmin: true, hasEarlyAccess: false });
  expect(await status(LIST)).toBe(403);
  expect(await status(DOWNLOAD)).toBe(403);
});

it('answers 404 without config, before any other guard', async () => {
  state.configured = false;
  expect(await status(LIST)).toBe(404);
  expect(await status(DOWNLOAD)).toBe(404);
});
