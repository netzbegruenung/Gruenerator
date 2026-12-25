import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __resetAsyncStorage } from '../test/stubs/async-storage';

import {
  MIN_DAYS_BETWEEN_ASKS,
  openStoreReviewPage,
  recordSuccessAndMaybeAskForReview,
  shouldAskForReview,
  type ReviewState,
} from './storeReview';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1);
// The expo-constants stub reports this version.
const VERSION = '0.0.0';

const state = (over: Partial<ReviewState> = {}): ReviewState => ({
  successes: 3,
  firstSuccessAt: T0,
  lastAskedAt: null,
  lastAskedVersion: null,
  ...over,
});

beforeEach(() => {
  __resetAsyncStorage();
  Platform.OS = 'ios';
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('shouldAskForReview', () => {
  it('fragt nach drei Erfolgen über mindestens drei Tage', () => {
    expect(shouldAskForReview(state(), T0 + 3 * DAY, VERSION)).toBe(true);
  });

  it('fragt nicht zu früh', () => {
    expect(shouldAskForReview(state({ successes: 2 }), T0 + 30 * DAY, VERSION)).toBe(false);
    expect(shouldAskForReview(state(), T0 + 2 * DAY, VERSION)).toBe(false);
  });

  it('fragt in derselben Version nie zweimal', () => {
    const asked = state({ lastAskedAt: T0, lastAskedVersion: VERSION });
    expect(shouldAskForReview(asked, T0 + 400 * DAY, VERSION)).toBe(false);
  });

  it('fragt in einer neuen Version erst nach der Pause wieder', () => {
    const asked = state({ lastAskedAt: T0, lastAskedVersion: '1.0.0' });
    expect(shouldAskForReview(asked, T0 + (MIN_DAYS_BETWEEN_ASKS - 1) * DAY, VERSION)).toBe(false);
    expect(shouldAskForReview(asked, T0 + MIN_DAYS_BETWEEN_ASKS * DAY, VERSION)).toBe(true);
  });
});

describe('recordSuccessAndMaybeAskForReview', () => {
  it('zählt mit und bittet beim dritten Erfolg nach drei Tagen einmal', async () => {
    await recordSuccessAndMaybeAskForReview(T0);
    await recordSuccessAndMaybeAskForReview(T0 + DAY);
    expect(StoreReview.requestReview).not.toHaveBeenCalled();

    await recordSuccessAndMaybeAskForReview(T0 + 3 * DAY);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);

    await recordSuccessAndMaybeAskForReview(T0 + 4 * DAY);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('bittet nicht, wo die Plattform es nicht kann (TestFlight), und fragt später', async () => {
    vi.mocked(StoreReview.isAvailableAsync).mockResolvedValueOnce(false);
    await AsyncStorage.setItem(
      'gruenerator.storeReview.v1',
      JSON.stringify(state({ successes: 2 }))
    );
    await recordSuccessAndMaybeAskForReview(T0 + 5 * DAY);
    expect(StoreReview.requestReview).not.toHaveBeenCalled();

    await recordSuccessAndMaybeAskForReview(T0 + 6 * DAY);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('behält den Zähler, wenn die Frage scheitert', async () => {
    vi.mocked(StoreReview.isAvailableAsync).mockRejectedValue(new Error('native'));
    await recordSuccessAndMaybeAskForReview(T0);
    await recordSuccessAndMaybeAskForReview(T0 + DAY);
    await recordSuccessAndMaybeAskForReview(T0 + 3 * DAY);
    const stored = JSON.parse(
      (await AsyncStorage.getItem('gruenerator.storeReview.v1')) ?? '{}'
    ) as ReviewState;
    expect(stored.successes).toBe(3);
    vi.mocked(StoreReview.isAvailableAsync).mockReset();
    vi.mocked(StoreReview.isAvailableAsync).mockResolvedValue(true);
  });

  it('wirft nie', async () => {
    vi.mocked(StoreReview.requestReview).mockRejectedValueOnce(
      new Error('ERR_STORE_REVIEW_FAILED')
    );
    await AsyncStorage.setItem('gruenerator.storeReview.v1', JSON.stringify(state()));
    await expect(recordSuccessAndMaybeAskForReview(T0 + 3 * DAY)).resolves.toBeUndefined();
  });
});

describe('openStoreReviewPage', () => {
  it('öffnet auf iOS den Schreib-Dialog im App Store', async () => {
    await openStoreReviewPage();
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://apps.apple.com/app/id6740809955?action=write-review'
    );
  });

  it('öffnet auf Android die Bewertungen im Play Store', async () => {
    Platform.OS = 'android';
    await openStoreReviewPage();
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=de.gruenerator.app&showAllReviews=true'
    );
  });
});
