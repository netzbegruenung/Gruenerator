/**
 * Rules for the MCP servers people add themselves.
 *
 * Greendesk is open to anyone who signs up, so its rules are tighter: https
 * only, because the request carries the person's token, and a cap per account.
 */
import { CURRENT_PRODUCT } from '../../config/product.js';
import {
  type UrlValidationResult,
  validateUrlForFetch,
} from '../../utils/validation/urlSecurity.js';

const OPEN_SIGN_UP = !CURRENT_PRODUCT.partyMembership;

/** Servers one account may keep; null = no cap. */
export const MAX_MCP_SERVERS: number | null = OPEN_SIGN_UP ? 10 : null;

export function validateMcpServerUrl(url: string): Promise<UrlValidationResult> {
  return validateUrlForFetch(url, OPEN_SIGN_UP ? { allowedProtocols: ['https:'] } : {});
}
