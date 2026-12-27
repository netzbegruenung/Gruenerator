/**
 * Gate of `/api/meetings`: instance admins only for now. The chat and MCP tools ask
 * `hasEarlyAccess(…, 'meetings')`. The calendar has its own grant.
 */
export const MEETINGS_ADMIN_ONLY = true;
