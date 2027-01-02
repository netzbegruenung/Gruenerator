'use client';

import { useMobileKeyboardOffset } from '@gruenerator/shared/hooks';
import { useIsMobile } from '@gruenerator/ui';
import { ArrowUp, Mic, PlusIcon } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

import { getMessageInputLabel, hasVoiceApi } from '../../lib/instanceState';
import { animalForModel, MODEL_ANIMALS } from '../../lib/modelAnimals/animals';
import { useScopedSelectedModel } from '../../lib/useScopedAgentState';
import { cn, composerToolbarButtonClass } from '../../lib/utils';
import { useAgentStore } from '../../stores/chatStore';

import {
  COMPOSER_AREA_CLASS,
  COMPOSER_PILL_ROW_CLASS,
  COMPOSER_TOOLBAR_CLASS,
  ROUND_BTN_BASE,
  composerInputClass,
  composerRootClass,
  defaultComposerPlaceholder,
  roundBtnSize,
  type ComposerVariant,
} from './composerFrame';
import { getShellDraft, updateShellDraft, useShellDraft } from './composerShellDraft';
import { PickerTrigger } from './modelAnimals/PickerTrigger';

/** The same query as assistant-ui's `unstable_insertNewlineOnTouchEnter`. */
const TOUCH_PRIMARY_QUERY = '(pointer: coarse) and (not (any-pointer: fine))';

/**
 * Stands in for `GrueneratorComposer` while the chat runtime loads: the same
 * frame around a plain textarea, so a person can start writing seconds earlier.
 * Text, caret and a send go to the real composer (`ComposerShellHandover`).
 * Everything that needs the runtime is drawn but disabled.
 *
 * Keep it free of assistant-ui: importing it would pull the runtime back in.
 */
export function ComposerShell({
  surface,
  variant,
}: {
  /** Whose draft this is, see `composerShellDraft`. */
  surface: string;
  variant: ComposerVariant;
}) {
  const isMobile = useIsMobile();
  const { text, submit } = useShellDraft(surface);
  const selectedModel = useScopedSelectedModel();
  const isMistral = useAgentStore((s) => s.selectedProvider === 'mistral');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useMobileKeyboardOffset(inputRef);

  // Layout effects, so focus and caret move within the commit that swaps one
  // field for the next: no keystroke falls in between and a phone keeps its
  // keyboard open. The cleanup still sees the field in the document.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const { caret } = getShellDraft(surface);
    if (caret) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(caret.start, caret.end);
    } else if (caret === undefined && !window.matchMedia('(pointer: coarse)').matches) {
      input.focus({ preventScroll: true });
    }
    return () =>
      updateShellDraft(surface, {
        composing: false,
        caret:
          document.activeElement === input
            ? { start: input.selectionStart, end: input.selectionEnd }
            : null,
      });
  }, [surface]);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }, [text]);

  const isEmpty = text.trim() === '';
  const send = () => {
    if (!isEmpty) updateShellDraft(surface, { submit: true });
  };

  const input = (
    <textarea
      ref={inputRef}
      name="input"
      rows={1}
      value={text}
      readOnly={submit}
      placeholder={defaultComposerPlaceholder(isMobile)}
      aria-label={getMessageInputLabel()}
      className={composerInputClass(variant, false)}
      onChange={(e) => updateShellDraft(surface, { text: e.target.value })}
      onCompositionStart={() => updateShellDraft(surface, { composing: true })}
      onCompositionEnd={(e) =>
        updateShellDraft(surface, { composing: false, text: e.currentTarget.value })
      }
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
        if (window.matchMedia(TOUCH_PRIMARY_QUERY).matches) return;
        e.preventDefault();
        send();
      }}
    />
  );
  const plus = (
    <button
      type="button"
      disabled
      aria-label="Aktionen und Modus"
      className={composerToolbarButtonClass(false)}
    >
      <PlusIcon className="h-5 w-5 stroke-[1.5px]" />
    </button>
  );
  const picker = (
    <PickerTrigger
      current={animalForModel(MODEL_ANIMALS, selectedModel)}
      reasoning={null}
      open={false}
      disabled
    />
  );
  const button =
    isEmpty && hasVoiceApi() ? (
      <button
        type="button"
        disabled
        aria-label="Diktat starten"
        className={cn(roundBtnSize(false), ROUND_BTN_BASE, 'text-foreground-muted')}
      >
        <Mic className="h-5 w-5" />
      </button>
    ) : (
      <button
        type="submit"
        disabled={isEmpty || submit}
        aria-label="Nachricht senden"
        className={cn(
          roundBtnSize(false),
          ROUND_BTN_BASE,
          'bg-primary-600 text-white',
          isEmpty && 'opacity-30'
        )}
      >
        {submit ? (
          <span className="block h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
        ) : (
          <ArrowUp className="h-5 w-5" />
        )}
      </button>
    );

  return (
    <div className={COMPOSER_AREA_CLASS}>
      <form
        className={composerRootClass(variant, isMistral)}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {variant === 'pill' ? (
          <div className={COMPOSER_PILL_ROW_CLASS}>
            {plus}
            {input}
            <span aria-hidden className="flex-1 sm:hidden" />
            {picker}
            {button}
          </div>
        ) : (
          <>
            {input}
            <div className={COMPOSER_TOOLBAR_CLASS}>
              <div className="flex items-center gap-1">{plus}</div>
              <div className="flex min-w-0 items-center gap-0.5 [&>*:not(.tierwahl-trigger)]:shrink-0">
                {picker}
                {button}
              </div>
            </div>
          </>
        )}
        <span role="status" className="sr-only">
          {submit ? 'Wird gesendet, sobald der Chat geladen ist.' : ''}
        </span>
      </form>
    </div>
  );
}
