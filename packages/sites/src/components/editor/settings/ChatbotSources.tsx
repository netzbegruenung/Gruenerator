import {
  SITE_CHATBOT_LIMITS,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
} from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import { FiBookOpen, FiFileText, FiPlus, FiX } from 'react-icons/fi';

import { CARD } from './SettingsRow';

const HINT = 'm-0 text-sm text-grey-600 dark:text-grey-400';

type Sources = Pick<SiteChatbotSettings, 'notebook_ids' | 'use_site_content'>;

/**
 * „Quellen“: only what the Chatbot answers from, each with a way out; the rest waits behind
 * „Quelle hinzufügen“. The Website itself counts as a source, but not against the limit.
 */
export function ChatbotSources({
  data,
  value,
  onChange,
  onSite,
}: {
  data: SiteChatbotResponse;
  value: Sources;
  onChange: (next: Partial<Sources>) => void;
  onSite: boolean;
}) {
  const headingId = useId();
  const hintId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const full = value.notebook_ids.length >= SITE_CHATBOT_LIMITS.notebooksMax;
  const names = new Map(
    [...data.notebooks, ...data.system_notebooks].map((notebook) => [notebook.id, notebook.name])
  );
  const open = <T extends { id: string }>(notebooks: readonly T[]) =>
    notebooks.filter((notebook) => !value.notebook_ids.includes(notebook.id));
  const own = open(data.notebooks);
  const system = open(data.system_notebooks);
  const siteOpen = onSite && !value.use_site_content;
  const nothingToAdd = !siteOpen && (full || own.length + system.length === 0);

  const chosen = [
    ...(onSite && value.use_site_content
      ? [
          {
            id: 'site',
            name: 'Diese Website',
            Icon: FiFileText,
            remove: () => onChange({ use_site_content: false }),
          },
        ]
      : []),
    ...value.notebook_ids.map((id) => ({
      id,
      name: names.get(id) ?? 'Nicht mehr verfügbares Notebook',
      Icon: FiBookOpen,
      remove: () => onChange({ notebook_ids: value.notebook_ids.filter((n) => n !== id) }),
    })),
  ];
  const add = (id: string) => onChange({ notebook_ids: [...value.notebook_ids, id] });

  return (
    <section aria-labelledby={headingId} className="grid gap-xs">
      <h3 id={headingId} className="m-0 text-base font-semibold text-foreground">
        Quellen
      </h3>
      {chosen.length > 0 ? (
        <ul
          aria-labelledby={headingId}
          className={`${CARD} divide-y divide-grey-200 dark:divide-grey-700`}
        >
          {chosen.map(({ id, name, Icon, remove }) => (
            <li key={id} className="flex min-h-[52px] items-center gap-3 ps-4 pe-1">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-grey-500" />
              <span className="min-w-0 flex-1 py-1 text-base leading-snug [overflow-wrap:anywhere]">
                {name}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label={`${name} entfernen`}
                onClick={() => {
                  // The pressed button is gone with its row, so focus moves to the add button. At
                  // the limit that one is disabled until this render lands. Not a frame later:
                  // focus arriving after the menu has opened closes it again.
                  flushSync(remove);
                  addRef.current?.focus();
                }}
              >
                <FiX aria-hidden="true" className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={HINT}>Noch keine Quelle. Ohne Quelle hat der Chatbot nichts zu sagen.</p>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={addRef}
            type="button"
            variant="outline"
            className="min-h-11 justify-self-start"
            disabled={nothingToAdd}
            aria-describedby={hintId}
          >
            <FiPlus aria-hidden="true" />
            Quelle hinzufügen
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="z-[1030] max-h-[min(60vh,420px)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto"
        >
          {siteOpen && (
            <DropdownMenuItem
              className="min-h-11"
              onSelect={() => onChange({ use_site_content: true })}
            >
              Diese Website
            </DropdownMenuItem>
          )}
          {own.length > 0 && (
            <DropdownMenuGroup>
              <DropdownMenuLabel>Deine Notebooks</DropdownMenuLabel>
              {own.map((notebook) => (
                <DropdownMenuItem
                  key={notebook.id}
                  className="min-h-11"
                  disabled={full}
                  onSelect={() => add(notebook.id)}
                >
                  {notebook.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          )}
          {system.length > 0 && (
            <DropdownMenuGroup>
              <DropdownMenuLabel>Grünes Wissen</DropdownMenuLabel>
              {system.map((notebook) => (
                <DropdownMenuItem
                  key={notebook.id}
                  className="min-h-11 flex-col items-start gap-0"
                  disabled={full}
                  onSelect={() => add(notebook.id)}
                >
                  <span>{notebook.name}</span>
                  <span className="text-sm text-grey-600 dark:text-grey-400">
                    {notebook.description}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <p id={hintId} className={HINT}>
        {full
          ? `Mehr als ${SITE_CHATBOT_LIMITS.notebooksMax} Notebooks gehen nicht.`
          : `Höchstens ${SITE_CHATBOT_LIMITS.notebooksMax} Notebooks.`}{' '}
        Besucher*innen sehen, woraus der Chatbot zitiert: Seiten im Netz als Link, eigene Uploads
        mit Titel und Zitat.
        {data.notebooks.length === 0 && ' Eigene Unterlagen lädst du in ein Notebook hoch.'}
      </p>
    </section>
  );
}
