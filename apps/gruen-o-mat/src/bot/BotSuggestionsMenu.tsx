import { useAui } from '@assistant-ui/react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { ChevronDown, Lightbulb, MessageCircleQuestion } from 'lucide-react';
import { useRef } from 'react';

/**
 * „Vorschläge ▾" under the composer, as on the Grünerator's own start page
 * (`apps/web/src/features/workplace/components/StartSuggestionsMenu.tsx`): picking one puts it
 * into the composer, sending stays with the visitor.
 */
export function BotSuggestionsMenu({ suggestions }: { suggestions: readonly string[] }) {
  const composer = useAui().composer;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickedRef = useRef(false);

  if (suggestions.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-foreground-muted transition-colors hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800"
        >
          <Lightbulb className="h-4 w-4" aria-hidden />
          <span>Vorschläge</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="bottom"
        className="w-[520px] max-w-[calc(100vw-2rem)] p-1.5"
        onCloseAutoFocus={(event) => {
          if (!pickedRef.current) return;
          pickedRef.current = false;
          event.preventDefault();
          triggerRef.current
            ?.closest('[data-bot-start]')
            ?.querySelector<HTMLTextAreaElement>('form.composer-root textarea')
            ?.focus();
        }}
      >
        {suggestions.map((text) => (
          <DropdownMenuItem
            key={text}
            title={text}
            className="min-h-11 gap-3 px-3 py-2 text-[15px] hover:bg-hover-alt"
            onSelect={() => {
              pickedRef.current = true;
              composer.setText(text);
            }}
          >
            <MessageCircleQuestion className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
            <span className="truncate whitespace-nowrap">{text}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
