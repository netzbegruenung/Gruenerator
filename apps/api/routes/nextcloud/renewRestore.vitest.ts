import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AddressInfo } from 'node:net';

const testConnection = vi.hoisted(() => vi.fn());
const renewShareLink = vi.hoisted(() => vi.fn());
const disconnectShareLink = vi.hoisted(() => vi.fn());
const restoreShareLink = vi.hoisted(() => vi.fn());

vi.mock('../../middleware/authMiddleware.js', () => ({
  requireAuth: (req: Request, _res: Response, next: NextFunction) => {
    (req as { user?: unknown }).user = { id: 'u1' };
    next();
  },
}));
vi.mock('../../services/api-clients/nextcloudApiClient.js', () => ({
  default: { create: () => Promise.resolve({ testConnection }) },
}));
vi.mock('../../services/files/wolkeDisconnect.js', () => ({
  disconnectShareLink,
  restoreShareLink,
}));
vi.mock('../../services/files/nextcloudShareWriter.js', () => ({
  permissionsAllowWriting: (permissions: string | null) => permissions === 'RGDNVCK',
}));
vi.mock('../../utils/integrations/nextcloud/index.js', () => ({
  NextcloudShareManager: {
    findAccessibleShareLink: () =>
      Promise.resolve({ id: 'a', share_link: 'https://wolke.example/s/x', password: 'geheim' }),
    validateShareLink: (url: string) =>
      url.includes('/s/')
        ? { isValid: true, baseUrl: 'https://wolke.example', shareToken: 'neu' }
        : { isValid: false },
    renewShareLink,
  },
}));
vi.mock('../../utils/integrations/nextcloud/linkCodec.js', () => ({
  toPublicShareLink: ({ password, ...link }: { password?: string }) => ({
    ...link,
    has_password: !!password,
  }),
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
  vi.resetAllMocks();
});

async function call(method: string, path: string, body?: object) {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('renew', () => {
  const NEW_LINK = 'https://wolke.example/s/neu';
  const renew = (body: object) => call('POST', '/share-links/a/renew', body);

  it('passes on whether the new link allows editing and never returns the password', async () => {
    testConnection.mockResolvedValue({ success: true, permissions: 'RG' });
    renewShareLink.mockResolvedValue({ link: { id: 'a', password: 'neu' }, writeRevoked: true });
    const { status, body } = await renew({ shareLink: NEW_LINK, password: 'neu' });
    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      shareLink: { id: 'a', has_password: true },
      writeRevoked: true,
      canWrite: false,
    });
    expect(renewShareLink).toHaveBeenCalledExactlyOnceWith(
      'u1',
      'a',
      expect.objectContaining({ share_link: NEW_LINK, password: 'neu', canWrite: false })
    );
  });

  it('switches writing off but does not claim a refusal when the rights are unreadable', async () => {
    testConnection.mockResolvedValue({ success: true });
    renewShareLink.mockResolvedValue({ link: { id: 'a' }, writeRevoked: true });
    expect((await renew({ shareLink: NEW_LINK })).body).toMatchObject({
      writeRevoked: true,
      canWrite: null,
    });
    expect(renewShareLink).toHaveBeenCalledWith(
      'u1',
      'a',
      expect.objectContaining({ canWrite: false })
    );
  });

  it('keeps the old link when the new one is not readable', async () => {
    testConnection.mockResolvedValue({ success: false, errorCode: 'password_required' });
    expect(await renew({ shareLink: NEW_LINK })).toMatchObject({
      status: 400,
      body: { errorCode: 'password_required' },
    });
    expect(await renew({ shareLink: 'https://wolke.example/apps/files' })).toMatchObject({
      status: 400,
      body: { errorCode: 'invalid_link' },
    });
    expect(renewShareLink).not.toHaveBeenCalled();
  });

  it.each([
    ['Share link already saved', 409],
    ['Share link not found', 404],
  ])('answers „%s“ with %i', async (message, status) => {
    testConnection.mockResolvedValue({ success: true, permissions: 'RG' });
    renewShareLink.mockRejectedValue(new Error(message));
    expect((await renew({ shareLink: NEW_LINK })).status).toBe(status);
  });
});

describe('disconnect and undo', () => {
  it('says whether the disconnect can be undone', async () => {
    disconnectShareLink.mockResolvedValue({ undoable: false });
    expect((await call('DELETE', '/share-links/a')).body).toEqual({
      success: true,
      deletedId: 'a',
      undoable: false,
    });
    expect(disconnectShareLink).toHaveBeenCalledExactlyOnceWith('u1', 'a');
  });

  it('restores only for the signed-in person, without the password', async () => {
    restoreShareLink.mockResolvedValue({ id: 'a', write_enabled: true, password: 'geheim' });
    const { status, body } = await call('POST', '/share-links/a/restore');
    expect(status).toBe(200);
    expect(body.shareLink).toEqual({ id: 'a', write_enabled: true, has_password: true });
    expect(restoreShareLink).toHaveBeenCalledExactlyOnceWith('u1', 'a');
  });

  it('answers 410 once the undo has expired', async () => {
    restoreShareLink.mockResolvedValue(null);
    expect((await call('POST', '/share-links/a/restore')).status).toBe(410);
  });
});

it('reports editing rights in the connection test instead of the raw letters', async () => {
  testConnection.mockResolvedValue({ success: true, permissions: 'RGDNVCK', folderName: 'Fotos' });
  expect((await call('POST', '/test-connection', { shareLinkId: 'a' })).body).toEqual({
    success: true,
    folderName: 'Fotos',
    canWrite: true,
  });
});
