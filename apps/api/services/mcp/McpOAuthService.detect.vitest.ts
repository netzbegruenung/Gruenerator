/**
 * Die Erkennung schlägt im Formular nur vor — falsch raten darf sie trotzdem
 * nicht: ein offener Server muss „keine" bekommen, ein OAuth-Server „oauth",
 * ein Token-Server „bearer", und ein kaputter Link darf nicht als Token-Server
 * durchgehen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const connect = vi.fn<() => Promise<void>>();
vi.mock('./UserMCPClient.js', () => ({
  UserMCPClient: class {
    connect = connect;
    close = vi.fn(async () => undefined);
  },
}));
vi.mock('@modelcontextprotocol/sdk/client/auth.js', () => ({
  discoverOAuthServerInfo: vi.fn(),
  discoverAuthorizationServerMetadata: vi.fn(),
  registerClient: vi.fn(),
  selectClientAuthMethod: vi.fn(),
  startAuthorization: vi.fn(),
  exchangeAuthorization: vi.fn(),
  refreshAuthorization: vi.fn(),
}));
vi.mock('./mcpOAuthState.js', () => ({
  consumeOAuthState: vi.fn(),
  generateState: vi.fn(),
  saveOAuthState: vi.fn(),
}));
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: vi.fn() }));
vi.mock('../../config/env.js', () => ({ env: { BASE_URL: 'https://gruenerator.eu' } }));
vi.mock('../../utils/redis/client.js', () => ({ ensureConnected: vi.fn(), redisClient: {} }));

import { discoverOAuthServerInfo } from '@modelcontextprotocol/sdk/client/auth.js';

import { McpOAuthService } from './McpOAuthService.js';

const URL_ = 'https://mcp.example.org/mcp';
const http = (code: number, message = `HTTP ${code}`) =>
  Object.assign(new Error(message), { code });

beforeEach(() => {
  connect.mockReset();
  vi.mocked(discoverOAuthServerInfo).mockReset();
});

describe('McpOAuthService.detectAuthType', () => {
  it('meldet „none", wenn der Handshake ohne Anmeldung klappt', async () => {
    connect.mockResolvedValue(undefined);
    expect(await McpOAuthService.detectAuthType(URL_)).toEqual({ authType: 'none', message: null });
    expect(discoverOAuthServerInfo).not.toHaveBeenCalled();
  });

  it('meldet „oauth" bei 401 mit Autorisierungsserver-Metadaten', async () => {
    connect.mockRejectedValue(http(401));
    vi.mocked(discoverOAuthServerInfo).mockResolvedValue({
      authorizationServerUrl: 'https://as.example.org',
      authorizationServerMetadata: { issuer: 'https://as.example.org' },
    } as never);
    expect(await McpOAuthService.detectAuthType(URL_)).toEqual({
      authType: 'oauth',
      message: null,
    });
  });

  it('meldet „bearer" bei 401 ohne OAuth-Discovery', async () => {
    connect.mockRejectedValue(http(401));
    vi.mocked(discoverOAuthServerInfo).mockRejectedValue(new Error('no metadata'));
    expect(await McpOAuthService.detectAuthType(URL_)).toEqual({
      authType: 'bearer',
      message: null,
    });
  });

  it('rät nicht, wenn der Server gar nicht antwortet', async () => {
    connect.mockRejectedValue(http(404));
    const result = await McpOAuthService.detectAuthType(URL_);
    expect(result.authType).toBeNull();
    expect(result.message).toMatch(/404/);
    expect(discoverOAuthServerInfo).not.toHaveBeenCalled();
  });
});
