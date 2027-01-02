import { create } from 'zustand';

import { draftGeneration } from '../../lib/composerDrafts';

/**
 * What a person typed into the composer shell before the real composer was
 * there. It lives outside React on purpose: when the chat runtime arrives,
 * `GrueneratorChatProvider` swaps its Suspense fallback for the real tree and
 * the whole page below it mounts anew, the shell included.
 */
export interface ShellDraft {
  text: string;
  /** An IME or a dead key is mid-word: swapping the field now would drop it. */
  composing: boolean;
  /** Sent from the shell: the real composer sends it as soon as it took over. */
  submit: boolean;
  /**
   * The caret of the last shell when it went away, `null` if it had no focus.
   * `undefined`: there was no shell yet.
   */
  caret: { start: number; end: number } | null | undefined;
}

const EMPTY: ShellDraft = { text: '', composing: false, submit: false, caret: undefined };

/** Keyed by surface, so a draft for one project never lands in another. */
const useShellDrafts = create<{ generation: number; drafts: Record<string, ShellDraft> }>(() => ({
  generation: 0,
  drafts: {},
}));

const read = (state: ReturnType<typeof useShellDrafts.getState>, surface: string): ShellDraft =>
  // Logged out in between: the draft belonged to the previous account.
  (state.generation === draftGeneration() ? state.drafts[surface] : undefined) ?? EMPTY;

export const useShellDraft = (surface: string): ShellDraft =>
  useShellDrafts((s) => read(s, surface));

export const getShellDraft = (surface: string): ShellDraft =>
  read(useShellDrafts.getState(), surface);

export function updateShellDraft(surface: string, patch: Partial<ShellDraft>): void {
  const generation = draftGeneration();
  useShellDrafts.setState((s) => ({
    generation,
    drafts: {
      ...(s.generation === generation ? s.drafts : {}),
      [surface]: { ...read(s, surface), ...patch },
    },
  }));
}

const forget = (surface: string) =>
  useShellDrafts.setState((s) => ({
    drafts: Object.fromEntries(Object.entries(s.drafts).filter(([key]) => key !== surface)),
  }));

/**
 * The last step, in the commit that removed the shell: focus and caret move to
 * the real field inside `container`, and a send from the shell goes out the
 * normal way, through the form.
 */
export function finishShellHandover(surface: string, container: HTMLElement | null): void {
  const { caret, submit } = getShellDraft(surface);
  forget(surface);
  const input = container?.querySelector('textarea');
  if (!input) return;
  if (caret) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(caret.start, caret.end);
  }
  if (submit) queueMicrotask(() => input.form?.requestSubmit());
}
