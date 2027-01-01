/**
 * Error Constants
 * User-friendly error messages and configuration
 */

/**
 * Sensitive field names to redact in logs
 */
export const SENSITIVE_FIELDS = [
  'password',
  'token',
  'key',
  'secret',
  'embedding',
  'apiKey',
  'api_key',
  'authorization',
] as const;

/**
 * Maximum string length in log context before truncation
 */
export const MAX_LOG_STRING_LENGTH = 1000;
