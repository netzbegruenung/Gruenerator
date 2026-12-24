/**
 * ts-rest router for /api/mcp/servers (EXPERIMENTAL).
 *
 * Per-user CRUD for external MCP servers plus a connection `test`. requireAuth
 * is applied at the prefix in routes.ts; every handler is user-scoped via
 * getAuthedUser.
 *
 * Every `:id` goes through `McpServerRegistry.resolveServerId` first: a known
 * connector's former synthetic id (`system-<key>`, still sent by pinned
 * connectors and shipped bundles) means the person's row for that key.
 */

import { mcpServersContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { asSystemMcpKey, parseManagedConnectorId } from '../../services/mcp/connectorAdapters.js';
import { connectRefreshingOnce } from '../../services/mcp/connectRefreshingOnce.js';
import { classifyMcpFailure, describeEmptyToolList } from '../../services/mcp/mcpFailure.js';
import { McpOAuthService } from '../../services/mcp/McpOAuthService.js';
import { McpRegistryService } from '../../services/mcp/McpRegistryService.js';
import { MAX_MCP_SERVERS, validateMcpServerUrl } from '../../services/mcp/mcpServerPolicy.js';
import {
  McpServerRegistry,
  RegistryConnectorPatchError,
} from '../../services/mcp/McpServerRegistry.js';
import { addThreadGrant } from '../../services/mcp/mcpThreadGrants.js';
import { UserMCPClient } from '../../services/mcp/UserMCPClient.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';
import {
  grantApproval,
  revokeApprovalsForServer,
  revokeStandingAllow,
} from '../chat/services/agenticLoop/toolApprovalRepo.js';
import { resolveToolGrant } from '../chat/services/threadPersistenceService.js';

import type { Application } from 'express';

/** What providers must have on file; null when BASE_URL is unset (OAuth can't run then). */
function redirectUriOrNull(): string | null {
  try {
    return McpOAuthService.redirectUri();
  } catch {
    return null;
  }
}

const log = createLogger('mcpServersContract');

const s = initServer();

/**
 * Approve a server's current tool definitions and revoke the standing "always
 * allow" of every tool whose definition changed — it was given for a
 * description that no longer exists. Shared by the settings button and the
 * chat grant card ("Immer", "Ablehnen").
 */
async function approveServerTools(userId: string, serverId: string) {
  const approved = await McpServerRegistry.approveTools(userId, serverId);
  if (!approved) return undefined;
  // Only `allow` rows: the chat card's "Ablehnen" writes `deny` for exactly
  // these tools right before calling this, and that must stay.
  for (const tool of approved.changed) {
    await revokeStandingAllow(userId, `mcp:${serverId}/${tool}`);
  }
  log.info('MCP tools approved', {
    server: approved.server.name,
    revokedStanding: approved.changed.length,
  });
  return approved.server;
}

export const mcpServersContractRouter = s.router(mcpServersContract, {
  list: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const servers = await McpServerRegistry.list(userId);
      return { status: 200 as const, body: { servers } };
    } catch (error) {
      log.error('list failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  registry: async (args) => {
    try {
      const page = await McpRegistryService.list({
        ...(args.query.search !== undefined && { search: args.query.search }),
        ...(args.query.cursor !== undefined && { cursor: args.query.cursor }),
      });
      return { status: 200 as const, body: { ...page, oauthRedirectUri: redirectUriOrNull() } };
    } catch (error) {
      log.error('registry failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  create: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      // SSRF: reject internal/localhost/metadata URLs before persisting a server
      // the backend would later connect to (CLAUDE.md external-clients rule).
      const urlCheck = await validateMcpServerUrl(args.body.url);
      if (!urlCheck.isValid) {
        return {
          status: 400 as const,
          body: { error: `Diese Server-URL ist nicht erlaubt: ${urlCheck.error ?? 'blockiert'}` },
        };
      }
      if (MAX_MCP_SERVERS !== null) {
        const owned = await McpServerRegistry.countOwn(userId);
        if (owned >= MAX_MCP_SERVERS) {
          return {
            status: 400 as const,
            body: {
              error: `Mehr als ${MAX_MCP_SERVERS} eigene Server sind nicht möglich. Entferne zuerst einen.`,
            },
          };
        }
      }
      const server = await McpServerRegistry.create(userId, {
        name: args.body.name,
        url: args.body.url,
        authType: args.body.authType,
        token: args.body.token ?? null,
        oauthClientId: args.body.oauthClientId ?? null,
        oauthClientSecret: args.body.oauthClientSecret ?? null,
      });
      return { status: 201 as const, body: { server } };
    } catch (error) {
      const message = (error as Error).message || 'Fehler';
      if (/unique|duplicate/i.test(message)) {
        return {
          status: 409 as const,
          body: { error: 'Ein Server mit diesem Namen existiert bereits.' },
        };
      }
      log.error('create failed', error);
      return { status: 500 as const, body: { error: message } };
    }
  },

  connectRegistryConnector: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const key = asSystemMcpKey(args.params.registryKey);
      const server = key ? await McpServerRegistry.connectRegistryConnector(userId, key) : null;
      if (!server) return { status: 404 as const, body: { error: 'Dienst nicht gefunden.' } };
      return { status: 200 as const, body: { server } };
    } catch (error) {
      log.error('connectRegistryConnector failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  update: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const id = await McpServerRegistry.resolveServerId(userId, args.params.id);
      if (!id) {
        // A web bundle from before 11/2026 switches a known connector on with
        // `PATCH system-<key> {enabled: true}` — for a person without a row
        // that IS connecting it.
        const key = parseManagedConnectorId(args.params.id);
        const onlyEnabling =
          args.body.enabled === true &&
          Object.entries(args.body).every(([k, v]) => k === 'enabled' || v === undefined);
        const server =
          key && onlyEnabling
            ? await McpServerRegistry.connectRegistryConnector(userId, key)
            : null;
        if (!server) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
        return { status: 200 as const, body: { server } };
      }
      // Re-validate when the URL is being changed (same SSRF guard as create).
      if (args.body.url !== undefined) {
        const urlCheck = await validateMcpServerUrl(args.body.url);
        if (!urlCheck.isValid) {
          return {
            status: 400 as const,
            body: { error: `Diese Server-URL ist nicht erlaubt: ${urlCheck.error ?? 'blockiert'}` },
          };
        }
      }
      const server = await McpServerRegistry.update(userId, id, {
        ...(args.body.name !== undefined && { name: args.body.name }),
        ...(args.body.url !== undefined && { url: args.body.url }),
        ...(args.body.authType !== undefined && { authType: args.body.authType }),
        ...(args.body.token !== undefined && { token: args.body.token }),
        ...(args.body.enabled !== undefined && { enabled: args.body.enabled }),
        ...(args.body.oauthClientId !== undefined && { oauthClientId: args.body.oauthClientId }),
        ...(args.body.oauthClientSecret !== undefined && {
          oauthClientSecret: args.body.oauthClientSecret,
        }),
      });
      if (!server) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      return { status: 200 as const, body: { server } };
    } catch (error) {
      // Refused, not ignored: silently dropping a rename would leave the client
      // showing a name the server never stored.
      if (error instanceof RegistryConnectorPatchError) {
        return {
          status: 400 as const,
          body: { error: 'Dieser Dienst lässt sich nur ein- und ausschalten.' },
        };
      }
      log.error('update failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  remove: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const id = await McpServerRegistry.resolveServerId(userId, args.params.id);
      if (!id) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      const registryKey = await McpServerRegistry.getRegistryKey(userId, id);
      const revoke = await McpOAuthService.tokenRevocation(userId, id);
      const deleted = await McpServerRegistry.delete(userId, id);
      if (!deleted) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      // Only once the row is gone, and without waiting on the provider.
      if (revoke) void revoke();
      // Die dauerhaften Werkzeug-Freigaben dieses Servers verlieren mit ihm
      // ihren Gegenstand — sie stünden sonst für immer in der Liste unter
      // „Konnektoren". Best-effort: das Entfernen selbst ist schon passiert.
      await revokeApprovalsForServer(userId, id);
      // A known connector's tools are keyed by its registry key, not the row.
      if (registryKey) await revokeApprovalsForServer(userId, registryKey, 'managed');
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('remove failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  test: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const configs = await McpServerRegistry.getConnectionConfigs(userId, args.params.id);
      const config = configs[0];
      if (!config)
        return { status: 404 as const, body: { error: 'Server nicht gefunden oder deaktiviert.' } };

      let client = new UserMCPClient(config);
      try {
        client = await connectRefreshingOnce(userId, client, config);
        const tools = await client.listTools();
        // Cache the tool list for chat mention hints + classifier context. A
        // known connector's tools come from its definition and shared cache,
        // not the row — the test itself still runs, which is the point of the
        // button.
        if (config.registryKey == null)
          await McpServerRegistry.saveToolsSnapshot(userId, config.id, tools);
        log.info('MCP test succeeded', {
          server: config.name,
          transport: client.transportKind,
          protocolVersion: client.protocolVersion,
          toolCount: tools.length,
          skippedTools: client.skippedTools,
          truncatedTools: client.truncatedTools,
          declaresTools: client.declaresTools,
        });
        // Eine leere Liste ist kein Erfolg. Welcher der beiden Gründe vorliegt,
        // verrät die `tools`-Capability — und die Abhilfe unterscheidet sich.
        const empty = tools.length === 0 ? describeEmptyToolList(client.declaresTools) : null;
        return {
          status: 200 as const,
          body: {
            ok: true,
            toolCount: tools.length,
            toolNames: tools.map((t) => t.name),
            error: null,
            transport: client.transportKind,
            protocolVersion: client.protocolVersion,
            skippedTools: client.skippedTools,
            truncatedTools: client.truncatedTools,
            ...(empty ? { reasonCode: empty.code, hint: empty.hint ?? null } : {}),
          },
        };
      } catch (err) {
        // Die Rohmeldung erreichte niemanden: dieser Zweig loggte nichts, und
        // `toUserFacingMessage` ersetzt alles Lange oder Mehrzeilige (etwa einen
        // ZodError) durch einen generischen Satz. Roh ins Log, klassifiziert ins
        // UI — ein 404, ein abgelaufenes Token und ein selbstsigniertes
        // Zertifikat brauchen drei verschiedene Sätze.
        const reason = classifyMcpFailure(err, { name: config.name, url: config.url });
        log.warn('MCP test failed', {
          server: config.name,
          url: config.url,
          transport: client.transportKind,
          reasonCode: reason.code,
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
        });
        return {
          status: 200 as const,
          body: {
            ok: false,
            toolCount: 0,
            toolNames: [],
            error: reason.message,
            transport: client.transportKind,
            protocolVersion: client.protocolVersion,
            skippedTools: 0,
            truncatedTools: 0,
            reasonCode: reason.code,
            hint: reason.hint ?? null,
          },
        };
      } finally {
        await client.close();
      }
    } catch (error) {
      log.error('test failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  approveTools: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      // Resolved first: a raw `system-…` id would fail the uuid cast as a 500
      // instead of a clean 404. A known connector's row has no drift, so
      // approving it is a no-op.
      const id = await McpServerRegistry.resolveServerId(userId, args.params.id);
      if (!id) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      const server = await approveServerTools(userId, id);
      if (!server) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      return { status: 200 as const, body: { server } };
    } catch (error) {
      log.error('approveTools failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  toolGrant: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { scope, threadId } = args.body;
      // Resolved first: a raw `system-…` id would fail the uuid cast as a 500.
      const serverId = await McpServerRegistry.resolveServerId(userId, args.params.id);
      if (!serverId) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      const pending = await McpServerRegistry.getPendingDrift(userId, serverId);
      if (!pending) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };

      // Only tools that are actually pending: the card's list is client input.
      const drifted = new Set([...(pending.drift?.changed ?? []), ...(pending.drift?.added ?? [])]);
      const tools = args.body.tools.filter((t) => drifted.has(t));

      if (scope === 'denied') {
        for (const tool of tools) {
          await grantApproval(
            userId,
            `mcp:${serverId}/${tool}`,
            `${pending.name} · ${tool}`,
            'deny'
          );
        }
        await approveServerTools(userId, serverId);
      } else if (scope === 'always') {
        await approveServerTools(userId, serverId);
      } else {
        // Pins the digests the catalog recorded for these tools. The key is
        // scoped to the caller's own server id, so a foreign thread id can only
        // ever affect how THIS user's server mounts there — i.e. nothing.
        const fingerprints: Record<string, string> = {};
        for (const tool of tools) {
          const digest = pending.drift?.fingerprints?.[tool];
          if (digest) fingerprints[tool] = digest;
        }
        if (Object.keys(fingerprints).length > 0) {
          await addThreadGrant(threadId, serverId, fingerprints);
        }
      }

      await resolveToolGrant(threadId, userId, serverId, scope).catch((err: unknown) => {
        log.warn('Grant card not marked resolved', { serverId, error: String(err) });
      });
      log.info('MCP tool grant', { server: pending.name, scope, tools: tools.length });
      return { status: 200 as const, body: { resolved: scope } };
    } catch (error) {
      log.error('toolGrant failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  detectAuth: async (args) => {
    try {
      getAuthedUser(args.req);
      const urlCheck = await validateMcpServerUrl(args.body.url);
      if (!urlCheck.isValid) {
        return {
          status: 400 as const,
          body: { error: `Diese Server-URL ist nicht erlaubt: ${urlCheck.error ?? 'blockiert'}` },
        };
      }
      return { status: 200 as const, body: await McpOAuthService.detectAuthType(args.body.url) };
    } catch (error) {
      log.error('detectAuth failed', error);
      return { status: 500 as const, body: { error: (error as Error).message || 'Fehler' } };
    }
  },

  oauthStart: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const id = await McpServerRegistry.resolveServerId(userId, args.params.id);
      if (!id) return { status: 404 as const, body: { error: 'Server nicht gefunden.' } };
      // Known connectors authenticate with a shared bearer from deploy env —
      // there is no per-user authorization to start.
      if (await McpServerRegistry.getRegistryKey(userId, id)) {
        return {
          status: 400 as const,
          body: { error: 'Dieser Dienst benötigt keine persönliche Anmeldung.' },
        };
      }
      const result = await McpOAuthService.startAuthorization(userId, id);
      return { status: 200 as const, body: result };
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      const code = (error as { code?: 'dcr_rejected' | 'no_oauth_support' }).code;
      const message = (error as Error).message || 'Fehler';
      const body = { error: message, ...(code && { code }) };
      if (statusCode === 404) return { status: 404 as const, body };
      if (statusCode === 400) return { status: 400 as const, body };
      log.error('oauthStart failed', error);
      return { status: 500 as const, body };
    }
  },
});

export function mountMcpServersContractRouter(app: Application): void {
  createExpressEndpoints(mcpServersContract, mcpServersContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'mcpServersContract'),
  });
}
