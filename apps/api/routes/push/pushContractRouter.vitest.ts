/**
 * Registrierung bindet das Gerät an die Sitzung — ohne Sitzung kein Push,
 * außer beim lokalen Dev-Bypass, der keine Sitzungszeile hat.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = { NODE_ENV: 'production', ALLOW_DEV_AUTH_BYPASS: false };
vi.mock('../../config/env.js', () => ({ env }));
const getSession = vi.fn();
vi.mock('../../config/betterAuth.js', () => ({ auth: { api: { getSession } } }));
const CONSENTED_AT = new Date('2026-12-21T10:00:00.000Z');
const registerPushDevice = vi.fn(async (_input: Record<string, unknown>) => ({
  id: 'dev-id',
  consentedAt: CONSENTED_AT,
}));
const unregisterPushDevice = vi.fn(async (_userId: string, _id: string) => {});
vi.mock('../../services/push/pushDevices.js', () => ({ registerPushDevice, unregisterPushDevice }));
const sendTestPush = vi.fn();
vi.mock('../../services/push/pushDelivery.js', () => ({ sendTestPush }));
const requireInstanceAdmin = vi.fn();
vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

const { DEV_BYPASS_USER_ID } = await import('../../config/devAuthBypass.js');
const { pushContractRouter } = await import('./pushContractRouter.js');

const KEY = Buffer.alloc(32, 7).toString('base64');
const body = {
  platform: 'ios' as const,
  token: 'apns-token',
  key: KEY,
  apnsEnvironment: 'sandbox' as const,
  consent: { version: '2026-12-21', givenAt: null },
};
const req = (userId: string) => ({ user: { id: userId }, headers: {} });

beforeEach(() => {
  vi.clearAllMocks();
  env.NODE_ENV = 'production';
  env.ALLOW_DEV_AUTH_BYPASS = false;
});

describe('pushContractRouter.register', () => {
  it('binds the device to the session that registered it', async () => {
    getSession.mockResolvedValue({ session: { id: 'sess-1' } });
    const res = await pushContractRouter.register({ req: req('u1'), body } as never);
    expect(res).toEqual({
      status: 200,
      body: { id: 'dev-id', consentedAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(registerPushDevice).toHaveBeenCalledWith({
      userId: 'u1',
      sessionId: 'sess-1',
      platform: 'ios',
      token: 'apns-token',
      key: Buffer.alloc(32, 7),
      apnsEnvironment: 'sandbox',
      consentVersion: '2026-12-21',
      consentGivenAt: null,
    });
  });

  it('carries the stamp of an earlier consent over to a rotated token', async () => {
    getSession.mockResolvedValue({ session: { id: 'sess-1' } });
    const consent = { version: '2026-12-21', givenAt: '2026-12-20T08:00:00.000Z' };
    await pushContractRouter.register({ req: req('u1'), body: { ...body, consent } } as never);
    expect(registerPushDevice).toHaveBeenCalledWith(
      expect.objectContaining({ consentGivenAt: new Date('2026-12-20T08:00:00.000Z') })
    );
  });

  it('refuses without a resolvable session', async () => {
    getSession.mockResolvedValue(null);
    const res = await pushContractRouter.register({ req: req('u1'), body } as never);
    expect(res.status).toBe(401);
    expect(registerPushDevice).not.toHaveBeenCalled();
  });

  it('allows a session-less row only for the local dev bypass', async () => {
    env.NODE_ENV = 'development';
    env.ALLOW_DEV_AUTH_BYPASS = true;
    await pushContractRouter.register({ req: req(DEV_BYPASS_USER_ID), body } as never);
    expect(getSession).not.toHaveBeenCalled();
    expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ sessionId: null }));

    env.NODE_ENV = 'production';
    getSession.mockResolvedValue(null);
    const res = await pushContractRouter.register({ req: req(DEV_BYPASS_USER_ID), body } as never);
    expect(res.status).toBe(401);
  });
});

describe('pushContractRouter.unregister', () => {
  it('deletes only within the authenticated user', async () => {
    await pushContractRouter.unregister({ req: req('u1'), params: { id: 'd1' } } as never);
    expect(unregisterPushDevice).toHaveBeenCalledWith('u1', 'd1');
  });
});

describe('pushContractRouter.test', () => {
  const call = () => pushContractRouter.test({ req: req('u1'), params: { id: 'd1' } } as never);

  it('refuses anyone who is not an instance admin, without sending', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    expect((await call()).status).toBe(403);
    expect(sendTestPush).not.toHaveBeenCalled();
  });

  it('passes on what Apple or Google answered', async () => {
    requireInstanceAdmin.mockResolvedValue(true);
    sendTestPush.mockResolvedValueOnce({ ok: true });
    expect(await call()).toEqual({ status: 200, body: { sent: true, reason: null } });
    expect(sendTestPush).toHaveBeenCalledWith('u1', 'd1');

    sendTestPush.mockResolvedValueOnce({ ok: false, status: 403, reason: 'InvalidProviderToken' });
    expect(await call()).toEqual({
      status: 200,
      body: { sent: false, reason: '403 InvalidProviderToken' },
    });
  });

  it('answers 404 for a device that is not registered', async () => {
    requireInstanceAdmin.mockResolvedValue(true);
    sendTestPush.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });
});
