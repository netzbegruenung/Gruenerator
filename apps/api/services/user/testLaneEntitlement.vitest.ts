import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isInstanceAdminMock, envMock } = vi.hoisted(() => ({
  isInstanceAdminMock: vi.fn(async (_id: string, _email?: string | null) => false),
  envMock: { NODE_ENV: 'development', ALLOW_DEV_AUTH_BYPASS: true },
}));

vi.mock('../../utils/adminAuthz.js', () => ({
  isInstanceAdmin: (id: string, email?: string | null) => isInstanceAdminMock(id, email),
}));
vi.mock('../../config/env.js', () => ({ env: envMock }));

import { DEV_BYPASS_USER_ID } from '../../config/devAuthBypass.js';

import { gateTestModelId, isTestLaneEntitled } from './testLaneEntitlement.js';

beforeEach(() => {
  isInstanceAdminMock.mockReset();
  isInstanceAdminMock.mockResolvedValue(false);
  envMock.NODE_ENV = 'development';
  envMock.ALLOW_DEV_AUTH_BYPASS = true;
});

describe('isTestLaneEntitled', () => {
  it('lets the dev bypass user in on a development server', async () => {
    expect(await isTestLaneEntitled(DEV_BYPASS_USER_ID)).toBe(true);
    expect(isInstanceAdminMock).not.toHaveBeenCalled();
  });

  it('does not let the bypass id in on production', async () => {
    envMock.NODE_ENV = 'production';
    expect(await isTestLaneEntitled(DEV_BYPASS_USER_ID)).toBe(false);
  });

  it('follows the instance-admin check for everyone else', async () => {
    expect(await isTestLaneEntitled('user-1')).toBe(false);
    isInstanceAdminMock.mockResolvedValue(true);
    expect(await isTestLaneEntitled('admin-1', 'a@example.org')).toBe(true);
    expect(isInstanceAdminMock).toHaveBeenLastCalledWith('admin-1', 'a@example.org');
  });

  it('refuses without a user', async () => {
    expect(await isTestLaneEntitled(null)).toBe(false);
  });
});

describe('gateTestModelId', () => {
  it('passes every other lane without a lookup', async () => {
    expect(await gateTestModelId('gruenerator-ultra', 'user-1')).toBe('gruenerator-ultra');
    expect(await gateTestModelId(null, 'user-1')).toBe(null);
    expect(isInstanceAdminMock).not.toHaveBeenCalled();
  });

  it('serves Gemma when the test lane is asked for without the right', async () => {
    expect(await gateTestModelId('gruenerator-test', 'user-1')).toBe('gruenerator-medium');
  });

  it('keeps the test lane for an admin', async () => {
    isInstanceAdminMock.mockResolvedValue(true);
    expect(await gateTestModelId('gruenerator-test', 'admin-1')).toBe('gruenerator-test');
  });
});
