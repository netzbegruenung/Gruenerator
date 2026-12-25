/**
 * Re-exported here so `toolRegistry.ts` and `workplaceToolsConfig.ts` keep
 * importing them from a file of their own (a value import between the two would
 * be a cycle); the URLs themselves are shared with mobile.
 */
export { MCP_GUIDE_URL, NEWSLETTER_SIGNUP_URL } from '@gruenerator/shared/links';
