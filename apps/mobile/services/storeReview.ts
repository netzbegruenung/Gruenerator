import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';

import { getErrorMessage } from '../utils/errors';

/**
 * The in-app rating prompt (SKStoreReviewController / Play In-App Review).
 *
 * Apple and Google both say: ask after something went well, never from a
 * button, and rarely. So the prompt hangs on a finished save to the gallery
 * and only comes once the person has had a few of those, has used the app for
 * some days, was not asked in the last months and runs a version they were
 * not asked in yet. The OS throttles on top (iOS: at most three times a year)
 * and may show nothing at all — the call has no result to act on.
 */

/** Storage key is frozen (F0): bump the suffix when the state changes shape. */
const STORAGE_KEY = 'gruenerator.storeReview.v1';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MIN_SUCCESSES = 3;
export const MIN_DAYS_SINCE_FIRST_SUCCESS = 3;
export const MIN_DAYS_BETWEEN_ASKS = 120;

const APP_STORE_ID = '6740809955';
const ANDROID_PACKAGE = 'de.gruenerator.app';

export interface ReviewState {
  successes: number;
  firstSuccessAt: number;
  lastAskedAt: number | null;
  lastAskedVersion: string | null;
}

export function shouldAskForReview(state: ReviewState, now: number, version: string): boolean {
  if (state.successes < MIN_SUCCESSES) return false;
  if (now - state.firstSuccessAt < MIN_DAYS_SINCE_FIRST_SUCCESS * DAY_MS) return false;
  if (state.lastAskedAt == null) return true;
  if (state.lastAskedVersion === version) return false;
  return now - state.lastAskedAt >= MIN_DAYS_BETWEEN_ASKS * DAY_MS;
}

async function loadState(): Promise<ReviewState | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ReviewState;
  } catch {
    return null;
  }
}

/**
 * Counts a finished save and, when the rules above allow it, asks the OS to
 * show the rating prompt. Never throws: a missing prompt is not an error the
 * person should hear about.
 */
export async function recordSuccessAndMaybeAskForReview(now: number = Date.now()): Promise<void> {
  try {
    const previous = await loadState();
    const state: ReviewState = previous
      ? { ...previous, successes: previous.successes + 1 }
      : { successes: 1, firstSuccessAt: now, lastAskedAt: null, lastAskedVersion: null };
    const version = Constants.expoConfig?.version ?? '0.0.0';
    // The count is stored before the ask: a rejecting ask must not lose it,
    // or the threshold is never reached.
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    if (shouldAskForReview(state, now, version) && (await StoreReview.isAvailableAsync())) {
      // Marked as asked before the call: a prompt the OS may already have
      // shown must not be requested again on every following save.
      const asked: ReviewState = { ...state, lastAskedAt: now, lastAskedVersion: version };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(asked));
      await StoreReview.requestReview();
    }
  } catch (error: unknown) {
    console.warn('[StoreReview] request failed:', getErrorMessage(error));
  }
}

/**
 * The store's own review page, for the settings row. A button may not call
 * `requestReview()` (the OS can silently show nothing, which reads as a dead
 * button), so it opens the write-review screen instead.
 */
export function storeReviewUrl(): string {
  return Platform.OS === 'ios'
    ? `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`
    : `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&showAllReviews=true`;
}

export async function openStoreReviewPage(): Promise<void> {
  try {
    await Linking.openURL(storeReviewUrl());
  } catch (error: unknown) {
    console.warn('[StoreReview] could not open store page:', getErrorMessage(error));
  }
}
