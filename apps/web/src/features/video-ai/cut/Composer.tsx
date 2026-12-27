/** The one field for changes in words. It says what it applies to and what it costs. */
import { cn } from '@gruenerator/ui';
import { ArrowUp, Loader2 } from 'lucide-react';
import { useRef } from 'react';

import { line } from './styles';

const MAX_FEEDBACK_CHARS = 1000;

export function Composer({
  scope,
  inScene,
  suggestions,
  draft,
  setDraft,
  running,
  onSend,
}: {
  /** „Ganzes Reel“ or „Nur Einstieg“. */
  scope: string;
  inScene: boolean;
  suggestions: readonly string[];
  draft: string;
  setDraft: (text: string) => void;
  running: boolean;
  onSend: (feedback: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const ready = draft.trim().length >= 2 && !running;
  const send = () => {
    if (ready) onSend(draft.trim());
    else field.current?.focus();
  };
  return (
    <div className="flex-none px-3.5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-0 md:pb-0">
      {suggestions.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {suggestions.map((text) => (
            <button
              key={text}
              type="button"
              className={cn(
                'min-h-10 cursor-pointer rounded-xl border px-3.5 text-[15px] hover:bg-hover-alt',
                line
              )}
              onClick={() => {
                setDraft(text);
                field.current?.focus();
              }}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          'flex items-end gap-2 rounded-[20px] border-[1.5px] bg-background py-1.5 pr-1.5 pl-4 shadow-md focus-within:border-primary-500',
          line
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-3 pt-1 text-sm leading-tight">
            <span className="truncate font-bold text-primary-600 dark:text-primary-200">
              {scope}
            </span>
            <span className="shrink-0 text-muted-foreground">0,1 Baum</span>
          </div>
          <textarea
            ref={field}
            aria-label="Änderung beschreiben"
            rows={1}
            maxLength={MAX_FEEDBACK_CHARS}
            value={draft}
            readOnly={running}
            placeholder={
              inScene ? 'Was soll in dieser Szene anders werden?' : 'Was soll anders werden?'
            }
            className="block max-h-32 w-full resize-none bg-transparent py-1 text-[17px] leading-snug outline-none [field-sizing:content] placeholder:text-muted-foreground"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
        </div>
        {/* Not `disabled`: the focus stays here while the round runs. */}
        <button
          type="button"
          aria-label="Senden"
          aria-disabled={!ready}
          onClick={send}
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] bg-primary-600 text-white aria-disabled:cursor-default aria-disabled:opacity-50"
        >
          {running ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <ArrowUp className="size-5" aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}
