'use client';

import { useAui, useAuiState } from '@assistant-ui/react';
import { useLayoutEffect } from 'react';

import { useUserProfileStore } from '../../stores/userProfileStore';

import { useShellDraft } from './composerShellDraft';

/**
 * Sits beside the real, still invisible composer and copies the shell's text
 * into it. `onReady` fires once both show the same text; every step runs in a
 * layout effect, so a keystroke lands either in the shell (and is copied) or in
 * the real field, never between them.
 */
export function ComposerShellHandover({
  surface,
  onReady,
}: {
  surface: string;
  onReady: () => void;
}) {
  const aui = useAui();
  const { text, composing, submit } = useShellDraft(surface);
  const composerText = useAuiState((s) => s.composer.text);
  // The role goes into the first request, so a send waits for the profile.
  const waiting = useUserProfileStore((s) => submit && !s.isHydrated);

  useLayoutEffect(() => {
    if (composing || waiting) return;
    if (text !== '' && composerText !== text) {
      aui.composer.setText(text);
      return;
    }
    onReady();
  }, [aui, text, composerText, composing, waiting, onReady]);

  return null;
}
