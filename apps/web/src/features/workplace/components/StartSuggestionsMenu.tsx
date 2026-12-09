import { useAui } from '@assistant-ui/react';
import { type StartSuggestionKind, startSuggestionsResponseSchema } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Image, Lightbulb, PenLine, Search } from 'lucide-react';
import { useRef } from 'react';

const KIND_ICON: Record<StartSuggestionKind, typeof Image> = {
  image: Image,
  text: PenLine,
  research: Search,
};

/** While the server is still writing them, ask once more after 6 s. */
const GENERATING_RETRY_MS = 6_000;

async function fetchStartSuggestions() {
  const res = await getContractsClient().startSuggestions.list();
  if (res.status !== 200) throw new Error('start suggestions unavailable');
  // A 200 is not proof of the shape: a stub, an SPA fallback or an older server
  // can answer with something else, and reading it unchecked crashed /start.
  return startSuggestionsResponseSchema.parse(res.body);
}

/** „Vorschläge ▾" under the start composer: 3–5 prompts from the person's own recent work. */
export function StartSuggestionsMenu() {
  const composer = useAui().composer;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickedRef = useRef(false);
  const { data } = useQuery({
    queryKey: ['start-suggestions'],
    queryFn: fetchStartSuggestions,
    staleTime: 5 * 60_000,
    refetchInterval: (query) =>
      query.state.data?.status === 'generating' && query.state.dataUpdateCount < 2
        ? GENERATING_RETRY_MS
        : false,
  });

  if (!data || data.suggestions.length === 0) return null;

  const focusComposer = () => {
    const root = triggerRef.current?.closest('div:has(form.composer-root)');
    root?.querySelector<HTMLTextAreaElement>('form.composer-root textarea')?.focus();
  };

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
          focusComposer();
        }}
      >
        {data.suggestions.map((s) => {
          const Icon = KIND_ICON[s.kind];
          return (
            <DropdownMenuItem
              key={s.text}
              title={s.text}
              className="min-h-11 gap-3 px-3 py-2 text-[15px] hover:bg-hover-alt"
              // Radix moves focus to the hovered item, and every focus move re-renders
              // all items. preventDefault skips that move (Radix checks it); the hover
              // colour comes from CSS, arrow keys still move the focus.
              onPointerMove={(event) => event.preventDefault()}
              onPointerLeave={(event) => event.preventDefault()}
              onSelect={() => {
                pickedRef.current = true;
                composer.setText(s.text);
              }}
            >
              <Icon className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
              <span className="truncate whitespace-nowrap">{s.text}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
