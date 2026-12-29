import {
  type GroupSort,
  type GroupSummary,
  sortGroups,
  splitArchivedGroups,
} from '@gruenerator/shared/groups';
import { marketplaceHref } from '@gruenerator/shared/marketplace';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  EntryList,
  listHeaderTool,
  WidgetNote,
} from '@gruenerator/ui';
import { useMemo, useState } from 'react';
import { PiSortAscending, PiStorefront } from 'react-icons/pi';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { ListHeader } from '../../../components/common/ListHeader';
import { CURRENT_PRODUCT, servesPath } from '../../../config/product';
import { useItemUsage } from '../../usage/useItemUsage';
import { type useGroups } from '../hooks/useGroups';

import { useNotebookEntries } from './notebookEntries';
import { ProjekteEntries, type ProjekteEntry } from './ProjekteEntries';
import { ProjektRow } from './ProjektRow';
import PublicGroupsSection from './PublicGroupsSection';
import { projektEntry, useRecentEntries } from './recentEntries';
import { useRecipeEntries } from './recipeEntries';

const SORT_LABELS: Record<GroupSort, string> = {
  recommended: 'Empfohlen',
  recent: 'Zuletzt genutzt',
  activity: 'Zuletzt aktiv',
  name: 'Name',
  newest: 'Neueste',
};

const RECENT = '/projekte';
const PROJECTS = '/projekte?tab=projekte';
const NOTEBOOKS = '/projekte?tab=notebooks';
const RECIPES = '/projekte?tab=rezepte';

const TABS = [
  { href: RECENT, label: 'Zuletzt' },
  { href: PROJECTS, label: 'Projekte' },
  { href: NOTEBOOKS, label: 'Notebooks' },
  { href: RECIPES, label: 'Rezepte' },
];

const EMPTY_PROJECTS =
  'Noch keine Projekte vorhanden. Erstelle dein erstes Projekt über den Knopf „Neu“.';
const ONLY_ARCHIVED = 'Deine Projekte sind alle archiviert. Du findest sie unter „Projekte“.';

function NotebooksTab({ search }: { search: string }) {
  return <ProjekteEntries {...useNotebookEntries()} search={search} />;
}

function RecipesTab({ search }: { search: string }) {
  const { shareDialog, ...recipes } = useRecipeEntries();
  return (
    <>
      <ProjekteEntries {...recipes} search={search} />
      {shareDialog}
    </>
  );
}

/** Unter „Zuletzt" sucht das Feld in allem, nicht nur im zuletzt Genutzten. */
function EverythingFound({
  projekte,
  search,
  onCreate,
}: {
  projekte: ProjekteEntry[];
  search: string;
  onCreate: (name: string) => void;
}) {
  const notebooks = useNotebookEntries();
  const { shareDialog, ...recipes } = useRecipeEntries();
  return (
    <>
      <ProjekteEntries
        entries={[...projekte, ...notebooks.entries, ...recipes.entries]}
        search={search}
        isPending={notebooks.isPending || recipes.isPending}
        note="Wird gesucht …"
        isMixed
        onCreate={onCreate}
      />
      {shareDialog}
    </>
  );
}

/** Ohne Nutzung stehen hier die Projekte, statt einer leeren ersten Seite. */
function RecentTab({ projekte, note }: { projekte: GroupSummary[]; note: string }) {
  const recent = useRecentEntries(projekte);
  return (
    <ProjekteEntries
      entries={recent.length > 0 ? recent : projekte.map(projektEntry)}
      search=""
      isPending={false}
      note={note}
      isMixed
    />
  );
}

function SortMenu({ sort, onSort }: { sort: GroupSort; onSort: (sort: GroupSort) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={listHeaderTool}
          aria-label={`Projekte sortieren: ${SORT_LABELS[sort]}`}
          title={`Sortieren: ${SORT_LABELS[sort]}`}
        >
          <PiSortAscending aria-hidden className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={sort} onValueChange={(v) => onSort(v as GroupSort)}>
          {(Object.keys(SORT_LABELS) as GroupSort[]).map((key) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {SORT_LABELS[key]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Übersicht auf `/projekte`: Projekte, Notebooks und Rezepte als Listen in Tabs. */
export function ProjekteOverview({
  groups,
  onCreate,
  onSuccessMessage,
  onErrorMessage,
}: {
  groups: Pick<
    ReturnType<typeof useGroups>,
    'userGroups' | 'isLoadingGroups' | 'isErrorGroups' | 'refetchGroups'
  >;
  /** Öffnet den Anlegen-Dialog, auf Wunsch mit einem Namen. */
  onCreate: (name?: string) => void;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = `/projekte?tab=${params.get('tab') ?? ''}`;
  const current = TABS.some(({ href }) => href === asked) ? asked : RECENT;
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<GroupSort>('recommended');

  const { userGroups, isLoadingGroups, isErrorGroups, refetchGroups } = groups;
  const { data: usage, isLoading: usageLoading } = useItemUsage('project');
  const { active, archived } = useMemo(() => {
    const split = splitArchivedGroups(userGroups ?? []);
    return { active: sortGroups(split.active, sort, usage ?? {}), archived: split.archived };
  }, [userGroups, sort, usage]);

  // „Noch keine Projekte" ist die härteste Aussage dieser Fläche und darf nur
  // aus einer bestätigt leeren Liste kommen. `userGroups` ist `query.data ?? []`,
  // also auch dann leer, wenn noch geladen wird oder der Abruf gescheitert ist —
  // ein Fehler bliebe hier sonst als „du hast nichts" stehen, weil
  // `refetchOnWindowFocus` aus ist und der Toast bei 401 unterdrückt wird. Warum
  // `isLoadingGroups` genau der richtige Ladezustand ist, steht am Hook.
  // Auch die Nutzung abwarten, sonst springt die Reihenfolge nach dem ersten Bild.
  const isPending = isLoadingGroups || usageLoading;
  const projectsState = isPending ? (
    <WidgetNote>Projekte werden geladen…</WidgetNote>
  ) : isErrorGroups ? (
    <div className="flex flex-col items-start gap-sm">
      <WidgetNote>Deine Projekte konnten nicht geladen werden.</WidgetNote>
      <Button
        variant="brand-outline"
        className="h-11 px-5 text-widget font-normal"
        onClick={() => void refetchGroups()}
      >
        Erneut versuchen
      </Button>
    </div>
  ) : null;

  return (
    <>
      <ListHeader
        title="Projekte"
        tabs={TABS}
        current={current}
        searchLabel="Projekte, Notebooks und Rezepte durchsuchen"
        searchPlaceholder="Name suchen"
        onSearch={setSearch}
        tools={
          current === PROJECTS && active.length > 1 ? (
            <SortMenu sort={sort} onSort={setSort} />
          ) : current === NOTEBOOKS && servesPath('/marktplatz') ? (
            <Button
              asChild
              variant="ghost"
              size="icon"
              className={listHeaderTool}
              title="Marktplatz"
            >
              <Link to={marketplaceHref({ tab: 'notebooks' })} aria-label="Notebooks im Marktplatz">
                <PiStorefront aria-hidden className="size-5" />
              </Link>
            </Button>
          ) : null
        }
        actions={[
          { label: 'Projekt', run: () => onCreate(), opensDialog: true },
          { label: 'Notebook', run: () => void navigate('/notebooks/neu') },
          { label: 'Rezept', run: () => void navigate('/projekte/rezept/neu') },
        ]}
      />

      {current === RECENT &&
        (projectsState ??
          (search ? (
            <EverythingFound
              projekte={[...active, ...archived].map(projektEntry)}
              search={search}
              onCreate={onCreate}
            />
          ) : (
            <RecentTab
              projekte={active}
              note={archived.length > 0 ? ONLY_ARCHIVED : EMPTY_PROJECTS}
            />
          )))}

      {current === PROJECTS && (
        <>
          {projectsState ??
            (search || archived.length === 0 || active.length > 0 ? (
              <ProjekteEntries
                // Die Suche findet auch Archiviertes; die Zeile nennt es so.
                entries={(search ? [...active, ...archived] : active).map(projektEntry)}
                search={search}
                isPending={false}
                note={EMPTY_PROJECTS}
                onCreate={onCreate}
              />
            ) : null)}
          {!search && archived.length > 0 && (
            <details className="mt-4">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground hover:text-foreground">
                Archiviert ({archived.length})
              </summary>
              <EntryList>
                {archived.map((g) => (
                  <ProjektRow key={g.id} projekt={g} />
                ))}
              </EntryList>
            </details>
          )}
          {CURRENT_PRODUCT.publicContent && (
            <PublicGroupsSection
              search={search}
              onSuccessMessage={onSuccessMessage}
              onErrorMessage={onErrorMessage}
            />
          )}
        </>
      )}
      {current === NOTEBOOKS && <NotebooksTab search={search} />}
      {current === RECIPES && <RecipesTab search={search} />}
    </>
  );
}
