/**
 * Type definitions for FastEmbedService
 * Defines interfaces for embedding generation, caching, and model information
 */

export interface ModelInfo {
  modelName: string;
  dimensions: number;
  maxSequenceLength: number;
  isInitialized: boolean;
  serverConnected?: boolean | undefined;
}

export interface CacheStats {
  enabled: boolean;
  keys: number;
  memoryInfo?: string | undefined;
  error?: string | undefined;
}

export interface RedisClient {
  isReady: boolean;
  get(key: string): Promise<string | null>;
  setEx(key: string, ttl: number, value: string): Promise<'OK' | void>;
  keys(pattern: string): Promise<string[]>;
  del(keys: string[]): Promise<number>;
  info(section: string): Promise<string>;
  once(event: string, callback: (...args: unknown[]) => void): void;
}
