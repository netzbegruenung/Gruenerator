/**
 * Keycloak Utilities Barrel Export
 * Provides all Keycloak-related utilities in one place
 */

// API Client exports
export { KeycloakApiClient } from './apiClient.js';
export type {
  KeycloakUser,
  FederatedIdentity,
  CreateUserData,
  UpdateUserData,
} from './apiClient.js';

// Authenticated Router exports
export { createAuthenticatedRouter } from './authenticatedRouter.js';
