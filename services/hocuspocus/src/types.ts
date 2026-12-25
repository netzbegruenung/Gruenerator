import { type CollabAuthFailureCode } from '@gruenerator/contracts/collab-auth';

import type { AuthService } from './auth.js';
import type { PostgresPersistence } from './persistence.js';

export type DbQueryFn = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export interface RedisLike {
  isReady: boolean;
  get(key: string): Promise<string | null>;
}

export interface AuthConfig {
  db: DbQueryFn;
  redis: RedisLike;
}

export interface AuthenticationData {
  documentName: string;
  requestHeaders: Headers;
  requestParameters: URLSearchParams;
  token?: string;
}

export type AuthenticationResult =
  | { authenticated: true; userId: string; userName: string; readOnly: boolean }
  | {
      authenticated: false;
      /** Sent to the client as the refusal reason. */
      code: CollabAuthFailureCode;
      /** For the log only. */
      reason: string;
    };

export interface HocuspocusConfig {
  port: number;
  host: string;
  persistence: PostgresPersistence;
  auth: AuthService;
  db: DbQueryFn;
}
