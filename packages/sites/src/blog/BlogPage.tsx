import {
  type Site,
  type SitePostListItem,
  type SitePostStatus,
  type SiteRole,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { formatPostDate } from '@gruenerator/sites-design';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Skeleton,
  ToggleGroup,
  ToggleGroupItem,
} from '@gruenerator/ui';
import { useDeferredValue, useId, useRef, useState } from 'react';
import { FiExternalLink, FiMoreHorizontal, FiPlus, FiTrash2 } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';
import { useSitesPaths } from '../SitesContext';

import { BlogApiError, useSitePostActions, useSitePosts, useSiteTerms } from './blogApi';

interface BlogPageProps {
  site: Site;
  role: SiteRole;
  locale: SupportedLocale;
  publicOrigin: string | null;
  /** „Im Chat entwerfen“ in the empty state; left out where there is no chat. */
  onDraftInChat?: (() => void) | null;
}

type StatusFilter = 'all' | SitePostStatus;

/** The same words as the app's blog list: open drafts, live articles. */
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'draft', label: 'Offen' },
  { value: 'published', label: 'Live' },
];

/** Below this many articles search and category filter only take room. */
const FILTERS_FROM = 10;

/**
 * The articles of one Website, as the blog workspace beside the editor's rail: filter, open,
 * start a new one. The page around it (bar, rail) belongs to the site editor.
 */
export function BlogPage({ site, role, locale, publicOrigin, onDraftInChat }: BlogPageProps) {
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const toast = useToast();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const q = useDeferredValue(search.trim());
  const { data, isLoading, error, refetch } = useSitePosts(site.id, {
    ...(status === 'all' ? {} : { status }),
    ...(q ? { q } : {}),
    ...(category ? { term: category } : {}),
  });
  const { data: all } = useSitePosts(site.id);
  const { data: terms = [] } = useSiteTerms(site.id);
  const { create, trash } = useSitePostActions(site.id);
  const [trashing, setTrashing] = useState<SitePostListItem | null>(null);
  const searchId = useId();
  const categoryId = useId();
  const canWrite = role !== 'viewer';
  const total = all?.posts.length ?? 0;
  const live = all?.posts.filter((post) => post.status === 'published').length ?? 0;
  const blogUrl =
    publicOrigin && site.is_published ? `${publicOrigin}/${site.subdomain}/blog` : null;
  const showFilters = total >= FILTERS_FROM;

  const hrefOf = (post: { id: string; documentId: string | null }) =>
    post.documentId
      ? paths.articleDocument(post.documentId)
      : paths.article(site.subdomain, post.id);

  // `create.isPending` is only true after a render; a double click comes before it.
  const starting = useRef(false);
  const startArticle = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      const post = await create.mutateAsync({});
      void navigate(hrefOf(post));
    } catch (failure) {
      if (failure instanceof BlogApiError) toast.error('Kein neuer Artikel', failure.message);
      else throw failure;
    } finally {
      starting.current = false;
    }
  };

  const runTrash = async (post: SitePostListItem) => {
    try {
      await trash.mutateAsync(post.id);
      toast.success(
        'Artikel im Papierkorb',
        'Unter „Papierkorb“ lässt er sich 30 Tage wiederherstellen.'
      );
    } catch (failure) {
      if (failure instanceof BlogApiError) toast.error('Nicht gelöscht', failure.message);
      else throw failure;
    }
  };

  const empty = !isLoading && !error && total === 0;

  return (
    <div className="h-full overflow-y-auto bg-background-pure">
      <div className="mx-auto flex max-w-[1080px] flex-col px-md py-lg md:px-xl md:py-xl">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <h1 className="m-0 text-3xl font-bold md:text-4xl">Blog</h1>
          {canWrite && !empty && (
            <Button onClick={() => void startArticle()} disabled={create.isPending}>
              <FiPlus aria-hidden /> Neuer Artikel
            </Button>
          )}
        </div>

        {empty ? (
          <EmptyBlog
            canWrite={canWrite}
            creating={create.isPending}
            onStart={() => void startArticle()}
            onDraftInChat={canWrite ? onDraftInChat : null}
          />
        ) : (
          <>
            {!site.is_published && live > 0 && (
              <p className="m-0 mt-md rounded-md bg-grey-100 px-sm py-xs text-sm dark:bg-grey-800">
                Veröffentlichte Artikel sind erst zu sehen, wenn die Website online ist.
              </p>
            )}
            {blogUrl && live > 0 && (
              <a
                href={blogUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-xs flex w-fit items-center gap-1 text-sm text-grey-600 hover:text-foreground dark:text-grey-400"
              >
                {blogUrl.replace(/^https?:\/\//, '')} <FiExternalLink aria-hidden />
              </a>
            )}

            <div className="mb-md mt-lg flex flex-wrap items-center gap-sm">
              <ToggleGroup
                type="single"
                value={status}
                onValueChange={(value) => value && setStatus(value as StatusFilter)}
                aria-label="Status"
              >
                {STATUS_FILTERS.map((filter) => (
                  <ToggleGroupItem key={filter.value} value={filter.value}>
                    {filter.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              {showFilters && (
                <>
                  <div className="flex-1" />
                  <div className="flex items-center gap-xs text-sm">
                    <label htmlFor={categoryId}>Kategorie</label>
                    <select
                      id={categoryId}
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                      className="h-9 rounded-md border border-grey-300 bg-background-pure px-2 dark:border-grey-700"
                    >
                      <option value="">Alle</option>
                      {terms
                        .filter((term) => term.kind === 'category')
                        .map((term) => (
                          <option key={term.id} value={term.slug}>
                            {term.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="w-full sm:w-72">
                    <label htmlFor={searchId} className="sr-only">
                      Artikel suchen
                    </label>
                    <Input
                      id={searchId}
                      type="search"
                      placeholder="Artikel suchen"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            {isLoading ? (
              <Skeleton className="h-64" />
            ) : error ? (
              <LoadErrorState onRetry={() => void refetch()} />
            ) : data && data.posts.length > 0 ? (
              <PostTable
                posts={data.posts}
                locale={locale}
                hrefOf={hrefOf}
                publicUrlOf={(post) =>
                  blogUrl && post.status === 'published' ? `${blogUrl}/${post.slug}` : null
                }
                onTrash={role === 'admin' ? setTrashing : null}
              />
            ) : (
              <p className="m-0 rounded-md border border-dashed border-grey-300 p-lg text-center text-grey-600 dark:border-grey-700 dark:text-grey-400">
                Keine Artikel für diese Auswahl.
              </p>
            )}
          </>
        )}
      </div>

      <ConfirmAlert
        open={trashing !== null}
        onOpenChange={(open) => !open && setTrashing(null)}
        title="Artikel in den Papierkorb?"
        description="Er ist dann nicht mehr online. Im Papierkorb lässt er sich 30 Tage lang als Entwurf wiederherstellen."
        confirmLabel="In den Papierkorb"
        onConfirm={() => {
          if (trashing) void runTrash(trashing);
          setTrashing(null);
        }}
      />
    </div>
  );
}

/** No article yet: write the first one, or let the chat draft it. */
function EmptyBlog({
  canWrite,
  creating,
  onStart,
  onDraftInChat,
}: {
  canWrite: boolean;
  creating: boolean;
  onStart: () => void;
  onDraftInChat?: (() => void) | null;
}) {
  return (
    <div className="mt-lg flex flex-col items-center gap-sm rounded-xl border border-dashed border-grey-300 px-md py-2xl text-center dark:border-grey-700">
      <h2 className="m-0 text-xl font-bold">Noch keine Artikel</h2>
      <p className="m-0 max-w-md text-grey-600 dark:text-grey-400">
        Auf deiner Website erscheint der Blog, sobald der erste Artikel live ist.
      </p>
      {canWrite && (
        <div className="mt-sm flex flex-wrap justify-center gap-sm">
          <Button onClick={onStart} disabled={creating}>
            <FiPlus aria-hidden /> Ersten Artikel schreiben
          </Button>
          {onDraftInChat && (
            <Button variant="outline" onClick={onDraftInChat}>
              Im Chat entwerfen
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function PostTable({
  posts,
  locale,
  hrefOf,
  publicUrlOf,
  onTrash,
}: {
  posts: SitePostListItem[];
  locale: SupportedLocale;
  hrefOf: (post: SitePostListItem) => string;
  publicUrlOf: (post: SitePostListItem) => string | null;
  onTrash: ((post: SitePostListItem) => void) | null;
}) {
  const navigate = useNavigate();
  return (
    <table className="w-full border-collapse text-[15px]">
      <thead>
        <tr className="text-left text-sm text-grey-600 dark:text-grey-400">
          <th className="h-10 pr-md font-normal">Titel</th>
          <th className="h-10 pr-md font-normal">Status</th>
          <th className="h-10 pr-md font-normal max-md:hidden">Kategorie</th>
          <th className="h-10 pr-md font-normal max-sm:hidden">Datum</th>
          <th className="h-10 w-11">
            <span className="sr-only">Aktionen</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {posts.map((post) => {
          const href = hrefOf(post);
          const title = post.title.trim() || 'Ohne Titel';
          const publicUrl = publicUrlOf(post);
          const open = () => void navigate(href);
          return (
            <tr key={post.id} className="border-t border-grey-200 dark:border-grey-700">
              <td className="py-sm pr-md">
                <a
                  href={href}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    open();
                  }}
                  className="text-[17px] font-bold text-foreground hover:underline"
                >
                  {title}
                </a>
              </td>
              <td className="py-sm pr-md">
                <Badge variant={post.status === 'published' ? 'default' : 'outline'}>
                  {post.status === 'published'
                    ? post.hasUnpublishedChanges
                      ? 'Live · geändert'
                      : 'Live'
                    : 'Offen'}
                </Badge>
              </td>
              <td className="py-sm pr-md text-grey-600 max-md:hidden dark:text-grey-400">
                {post.categories.map((c) => c.name).join(', ') || '–'}
              </td>
              <td className="py-sm pr-md text-grey-600 max-sm:hidden dark:text-grey-400">
                {post.status === 'published' && post.publishedAt
                  ? formatPostDate(post.publishedAt, locale)
                  : `bearbeitet ${formatPostDate(post.updatedAt, locale)}`}
              </td>
              <td className="py-xs">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Mehr zu: ${title}`}>
                      <FiMoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={open}>Öffnen</DropdownMenuItem>
                    {publicUrl && (
                      <DropdownMenuItem asChild>
                        <a href={publicUrl} target="_blank" rel="noreferrer">
                          <FiExternalLink aria-hidden />
                          Ansehen
                        </a>
                      </DropdownMenuItem>
                    )}
                    {onTrash && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => onTrash(post)}>
                          <FiTrash2 aria-hidden />
                          In den Papierkorb
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
