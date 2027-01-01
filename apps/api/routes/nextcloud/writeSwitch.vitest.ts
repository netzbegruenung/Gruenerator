import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { AddressInfo } from 'node:net';

const readRootPermissions = vi.hoisted(() => vi.fn());
const updateShareLink = vi.hoisted(() => vi.fn());

vi.mock('../../middleware/authMiddleware.js', () => ({
  requireAuth: (req: Request, _res: Response, next: NextFunction) => {
    (req as { user?: unknown }).user = { id: 'u1' };
    next();
  },
}));
vi.mock('../../services/api-clients/nextcloudApiClient.js', () => ({
  default: { create: () => Promise.resolve({ readRootPermissions }) },
}));
vi.mock('../../utils/integrations/nextcloud/index.js', () => ({
  NextcloudShareManager: {
    getShareLinks: () =>
      Promise.resolve([{ id: 'a', share_link: 'https://wolke.example/s/x', password: null }]),
    updateShareLink,
  },
}));
vi.mock('../../utils/integrations/nextcloud/linkCodec.js', () => ({
  toPublicShareLink: (link: unknown) => link,
}));
vi.mock('../../services/files/nextcloudShareWriter.js', () => ({
  permissionsAllowWriting: (permissions: string | null) => permissions === 'RGDNVCK',
}));

const { default: router } = await import('./nextcloudApi.js');
const server = express().use(express.json()).use(router).listen(0);

beforeAll(async () => {
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
});
afterAll(() => {
  server.close();
});
beforeEach(() => {
  readRootPermissions.mockReset();
  updateShareLink.mockReset().mockResolvedValue({ id: 'a', write_enabled: true });
});

async function enableWriting() {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/share-links/a`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ write_enabled: true }),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

it('enables writing when Nextcloud reports an editable share', async () => {
  readRootPermissions.mockResolvedValue('RGDNVCK');
  expect((await enableWriting()).status).toBe(200);
  expect(updateShareLink).toHaveBeenCalledOnce();
});

it('refuses a read-only share with the reason', async () => {
  readRootPermissions.mockResolvedValue('RG');
  expect(await enableWriting()).toMatchObject({
    status: 400,
    body: { code: 'no_write_permission' },
  });
  expect(updateShareLink).not.toHaveBeenCalled();
});

it.each([
  ['Nextcloud does not answer', () => Promise.reject(new Error('timeout'))],
  ['the answer carries no permissions', () => Promise.resolve(null)],
])('does not claim the share is read-only when %s', async (_name, read) => {
  readRootPermissions.mockImplementation(read);
  const { status, body } = await enableWriting();
  expect(status).toBe(502);
  expect(body.code).toBe('permissions_unreadable');
  expect(body.message).not.toContain('erlaubt kein Bearbeiten');
  expect(updateShareLink).not.toHaveBeenCalled();
});
