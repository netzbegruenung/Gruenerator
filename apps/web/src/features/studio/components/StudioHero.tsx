import { useAgentStore } from '@gruenerator/chat/stores';
import { Button, Input, ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { useState, type FormEvent, type JSX, type ReactNode } from 'react';
import { HiArrowRight } from 'react-icons/hi2';
import { useNavigate } from 'react-router-dom';

type HeroMode = 'describe' | 'search';

interface StudioHeroProps {
  /** What the search mode types; the page filters its library by it. */
  search: string;
  onSearch: (next: string) => void;
  /** Icon links right of the heading. */
  toolbar?: ReactNode;
}

/**
 * The head of the Studio: one field with two modes. „Beschreiben" hands the text
 * to the chat composer (the chat is the one place designs are generated),
 * „Suchen" filters what is already in the Studio.
 */
export function StudioHero({ search, onSearch, toolbar }: StudioHeroProps): JSX.Element {
  const navigate = useNavigate();
  const [mode, setMode] = useState<HeroMode>('describe');
  const [draft, setDraft] = useState('');

  const switchMode = (next: string) => {
    if (next !== 'describe' && next !== 'search') return;
    // A search left behind would keep filtering the library unseen.
    if (next === 'describe') onSearch('');
    setMode(next);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (mode !== 'describe' || !text) return;
    useAgentStore.getState().setPendingDraft(text);
    void navigate('/chat');
  };

  return (
    <div className="flex flex-col gap-md">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-md">
        <h1 className="m-0 text-[clamp(1.375rem,3vw,1.75rem)] leading-tight font-bold text-balance text-foreground-heading">
          Was gestaltest du heute?
        </h1>
        {toolbar ? (
          <div className="flex items-center gap-1 text-grey-500 pointer-coarse:gap-2">
            {toolbar}
          </div>
        ) : null}
      </div>

      <form
        onSubmit={submit}
        className="flex max-w-[44rem] flex-col gap-sm sm:flex-row sm:items-center"
      >
        <ToggleGroup
          type="single"
          variant="outline"
          value={mode}
          onValueChange={switchMode}
          aria-label="Modus"
          className="shrink-0"
        >
          <ToggleGroupItem value="describe">Beschreiben</ToggleGroupItem>
          <ToggleGroupItem value="search">Suchen</ToggleGroupItem>
        </ToggleGroup>
        {mode === 'describe' ? (
          <>
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="z. B. Sharepic zum Infostand am Samstag"
              aria-label="Beschreibe, was du gestalten willst"
              className="h-10 min-w-0 flex-1"
            />
            <Button type="submit" variant="brand" disabled={!draft.trim()} className="shrink-0">
              Im Chat erstellen
              <HiArrowRight aria-hidden className="size-4" />
            </Button>
          </>
        ) : (
          <Input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Studio durchsuchen…"
            aria-label="Studio durchsuchen"
            className="h-10 min-w-0 flex-1"
          />
        )}
      </form>
    </div>
  );
}
