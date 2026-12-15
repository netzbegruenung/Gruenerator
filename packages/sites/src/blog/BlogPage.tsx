import {
  type Site,
  type SitePostListItem,
  type SitePostStatus,
  type SiteRole,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { formatPostDate } from '@gruenerator/sites-design';
import { Button, Input, Skeleton, ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { useDeferredValue, useId, useState } from 'react';
import { FiArrowLeft, FiExternalLink, FiPlus } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { useToast } from '../hooks/useToast';
import { useSitesPaths } from '../SitesContext';

import { BlogApiError, useSitePostActions, useSitePosts, useSiteTerms } from './blogApi';

interface BlogPageProps {
  site: Site;
  role: SiteRole;
  locale: SupportedLocale;
  publicOrigin: string | null;
}

type StatusFilter = 'all' | SitePostStatus;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'published', label: 'Veröffentlicht' },
  { value: 'draft', label: 'Entwürfe' },
];

/** The articles of one Website: filter, search, open, start a new one. */
export function BlogPage({ site, role, locale, publicOrigin }: BlogPageProps) {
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
  const { create } = useSitePostActions(site.id);
  const searchId = useId();
  const categoryId = useId();
  const canWrite = role !== 'viewer';
  const total = all?.posts.length ?? 0;
  const live = all?.posts.filter((post) => post.status === 'published').length ?? 0;
  const blogUrl =
    publicOrigin && site.is_published ? `${publicOrigin}/${site.subdomain}/blog` : null;

  const startArticle = async () => {
    try {
      const post = await create.mutateAsync({});
      void navigate(paths.article(site.subdomain, post.id));
    } catch (failure) {
      if (failure instanceof BlogApiError) toast.error('Kein neuer Artikel', failure.message);
      else throw failure;
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-11 shrink-0 items-center gap-xs border-b border-grey-200 bg-background-pure px-xs dark:border-grey-700">
        <Button variant="ghost" size="sm" onClick={() => void navigate(paths.site(site.subdomain))}>
          <FiArrowLeft aria-hidden /> Website bearbeiten
        </Button>
        <span className="truncate text-sm font-medium">{site.site_title}</span>
        {blogUrl && live > 0 && (
          <a
            href={blogUrl}
            target="_blank"
            rel="noreferrer"
            className="ml-auto flex items-center gap-1 truncate text-sm text-grey-600 hover:text-foreground dark:text-grey-400"
          >
            {blogUrl.replace(/^https?:\/\//, '')} <FiExternalLink aria-hidden />
          </a>
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-md px-md py-lg">
          <div className="flex flex-wrap items-end justify-between gap-sm">
            <div>
              <h1 className="m-0 text-2xl font-bold">Blog</h1>
              <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
                {`${total} Artikel · ${live} veröffentlicht · ${total - live} ${total - live === 1 ? 'Entwurf' : 'Entwürfe'}`}
              </p>
            </div>
            {canWrite && (
              <Button onClick={() => void startArticle()} disabled={create.isPending}>
                <FiPlus aria-hidden /> Neuer Artikel
              </Button>
            )}
          </div>

          {!site.is_published && live > 0 && (
            <p className="m-0 rounded-md bg-grey-100 px-sm py-xs text-sm dark:bg-grey-800">
              Veröffentlichte Artikel sind erst zu sehen, wenn die Website online ist.
            </p>
          )}

          <div className="flex flex-wrap items-end gap-sm">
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
            <div className="min-w-48 flex-1">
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
          </div>

          {isLoading ? (
            <Skeleton className="h-64" />
          ) : error ? (
            <LoadErrorState onRetry={() => void refetch()} />
          ) : data && data.posts.length > 0 ? (
            <PostTable
              posts={data.posts}
              locale={locale}
              hrefOf={(post) => paths.article(site.subdomain, post.id)}
            />
          ) : (
            <p className="m-0 rounded-md border border-dashed border-grey-300 p-lg text-center text-grey-600 dark:border-grey-700 dark:text-grey-400">
              {total === 0
                ? 'Noch keine Artikel. Der erste Artikel macht das Blog sichtbar, sobald er veröffentlicht ist.'
                : 'Keine Artikel für diese Auswahl.'}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function PostTable({
  posts,
  locale,
  hrefOf,
}: {
  posts: SitePostListItem[];
  locale: SupportedLocale;
  hrefOf: (post: SitePostListItem) => string;
}) {
  const navigate = useNavigate();
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-grey-200 text-left text-grey-600 dark:border-grey-700 dark:text-grey-400">
          <th className="py-xs pr-sm font-medium">Titel</th>
          <th className="py-xs pr-sm font-medium max-md:hidden">Kategorie</th>
          <th className="py-xs pr-sm font-medium">Status</th>
          <th className="py-xs font-medium max-sm:hidden">Datum</th>
        </tr>
      </thead>
      <tbody>
        {posts.map((post) => {
          const href = hrefOf(post);
          return (
            <tr key={post.id} className="border-b border-grey-100 dark:border-grey-800">
              <td className="py-sm pr-sm">
                <a
                  href={href}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    void navigate(href);
                  }}
                  className="font-semibold text-foreground hover:underline"
                >
                  {post.title.trim() || 'Ohne Titel'}
                </a>
                {post.tags.length > 0 && (
                  <span className="block text-xs text-grey-600 dark:text-grey-400">
                    {post.tags.map((tag) => tag.name).join(' · ')}
                  </span>
                )}
              </td>
              <td className="py-sm pr-sm max-md:hidden">
                {post.categories.map((c) => c.name).join(', ') || '–'}
              </td>
              <td className="py-sm pr-sm">
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-xs font-medium',
                    post.status === 'published'
                      ? 'bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200'
                      : 'bg-yellow-50 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100'
                  )}
                >
                  {post.status === 'published'
                    ? post.hasUnpublishedChanges
                      ? 'Veröffentlicht · geändert'
                      : 'Veröffentlicht'
                    : 'Entwurf'}
                </span>
              </td>
              <td className="py-sm text-grey-600 max-sm:hidden dark:text-grey-400">
                {post.status === 'published' && post.publishedAt
                  ? formatPostDate(post.publishedAt, locale)
                  : `bearbeitet ${formatPostDate(post.updatedAt, locale)}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
