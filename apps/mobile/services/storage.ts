import * as SecureStore from 'expo-secure-store';

import { getErrorMessage } from '../utils/errors';

const STORAGE_KEYS = {
  AUTH_TOKEN: 'auth_token',
  AUTH_USER: 'auth_user',
  AUTH_EXPIRES_AT: 'auth_expires_at',
  AUTH_PROFILE_SYNCED_AT: 'auth_profile_synced_at',
  AUTH_LOGIN_VERIFIER: 'auth_login_verifier',
} as const;

/**
 * Secure storage service for sensitive data
 * Uses expo-secure-store which encrypts data on device
 */
export const secureStorage = {
  async getToken(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(STORAGE_KEYS.AUTH_TOKEN);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to get token:', getErrorMessage(error));
      return null;
    }
  },

  async setToken(token: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_TOKEN, token);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to set token:', getErrorMessage(error));
      throw error;
    }
  },

  async removeToken(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_TOKEN);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to remove token:', getErrorMessage(error));
    }
  },

  async getUser(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(STORAGE_KEYS.AUTH_USER);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to get user:', getErrorMessage(error));
      return null;
    }
  },

  async setUser(userJson: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_USER, userJson);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to set user:', getErrorMessage(error));
      throw error;
    }
  },

  async removeUser(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_USER);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to remove user:', getErrorMessage(error));
    }
  },

  async getExpiresAt(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(STORAGE_KEYS.AUTH_EXPIRES_AT);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to get expiresAt:', getErrorMessage(error));
      return null;
    }
  },

  async setExpiresAt(expiresAt: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_EXPIRES_AT, expiresAt);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to set expiresAt:', getErrorMessage(error));
    }
  },

  async removeExpiresAt(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_EXPIRES_AT);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to remove expiresAt:', getErrorMessage(error));
    }
  },

  async getProfileSyncedAt(): Promise<number | null> {
    try {
      const value = await SecureStore.getItemAsync(STORAGE_KEYS.AUTH_PROFILE_SYNCED_AT);
      return value ? Number(value) : null;
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to get profileSyncedAt:', getErrorMessage(error));
      return null;
    }
  },

  async setProfileSyncedAt(at: number): Promise<void> {
    try {
      await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_PROFILE_SYNCED_AT, String(at));
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to set profileSyncedAt:', getErrorMessage(error));
    }
  },

  async removeProfileSyncedAt(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_PROFILE_SYNCED_AT);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to remove profileSyncedAt:', getErrorMessage(error));
    }
  },

  async getLoginVerifier(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(STORAGE_KEYS.AUTH_LOGIN_VERIFIER);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to get loginVerifier:', getErrorMessage(error));
      return null;
    }
  },

  async setLoginVerifier(verifier: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_LOGIN_VERIFIER, verifier);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to set loginVerifier:', getErrorMessage(error));
      throw error;
    }
  },

  async removeLoginVerifier(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_LOGIN_VERIFIER);
    } catch (error: unknown) {
      console.error('[SecureStorage] Failed to remove loginVerifier:', getErrorMessage(error));
    }
  },

  // Leaves the login verifier: a session expiring at launch must not break a
  // login that is waiting for its callback.
  async clearAll(): Promise<void> {
    await Promise.all([
      this.removeToken(),
      this.removeUser(),
      this.removeExpiresAt(),
      this.removeProfileSyncedAt(),
    ]);
  },
};

export { STORAGE_KEYS };
