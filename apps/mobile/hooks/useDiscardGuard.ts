import { usePreventRemove } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

/**
 * Asks before a screen with unsaved input goes away (Apple HIG: confirm a
 * swipe-down dismissal of a sheet with unsaved changes; same for Android back).
 * react-native-screens blocks the native swipe while removal is prevented and
 * reports it as a POP, so one `usePreventRemove` covers swipe, "Abbrechen"
 * and hardware back. Wording matches the editors ("Ungespeicherte Änderungen").
 *
 * `repeat()` re-dispatches the blocked action past the guard (a plain
 * `dispatch` would hit the same guard again).
 *
 * Returns `release`: call it right before leaving on purpose (after a
 * successful save) — the `dirty` state would still be true for one render.
 */
export function useDiscardGuard(dirty: boolean): () => void {
  const releasedRef = useRef(false);

  usePreventRemove(dirty, ({ repeat }) => {
    if (releasedRef.current) {
      repeat();
      return;
    }
    Alert.alert('Ungespeicherte Änderungen', 'Möchtest du die Änderungen verwerfen?', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      {
        text: 'Verwerfen',
        style: 'destructive',
        onPress: () => {
          releasedRef.current = true;
          repeat();
        },
      },
    ]);
  });

  return useCallback(() => {
    releasedRef.current = true;
  }, []);
}
