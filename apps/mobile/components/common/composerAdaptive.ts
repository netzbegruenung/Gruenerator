/** The rules of the `adaptive` composer, apart from its look (`ComposerShell`). */

/**
 * Large while someone writes. Not tied to the keyboard: with a hardware keyboard,
 * or a draft left standing after it closed, the composer is large without one.
 */
export function composerIsExpanded({
  focused,
  hasText,
  heldOpen,
}: {
  focused: boolean;
  hasText: boolean;
  /** The model sheet took the focus away and will give it back. */
  heldOpen: boolean;
}): boolean {
  return focused || hasText || heldOpen;
}

/** What stands right of the mic. */
export function composerTrailing({
  running,
  hasText,
  hasAccessory,
}: {
  running: boolean;
  hasText: boolean;
  hasAccessory: boolean;
}): 'cancel' | 'send' | 'accessory' | 'none' {
  if (running) return 'cancel';
  if (hasText) return 'send';
  return hasAccessory ? 'accessory' : 'none';
}
