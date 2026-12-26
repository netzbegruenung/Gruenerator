/**
 * „Als Blogbeitrag auf Website …“: the document becomes an article draft in the blog of one of
 * the person's Websites, and the article editor opens. Nothing goes online here — publishing
 * stays in the article editor, where cover picture, category and teaser are checked.
 *
 * A one-time copy: the article does not follow later changes of the document.
 */
import {
  type ArticleDoc,
  SITE_POST_TITLE_MAX,
  type SiteListItem,
  siteBlogErrorSchema,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useModalDialog } from './useModalDialog';

export interface BlogArticleDraft {
  title: string;
  excerpt: string;
  body: ArticleDoc;
  /** Pictures a Website may not show (placeholders, outside URLs), left out of the body. */
  droppedImages: number;
}

/** The same key as the Sites overview, so both share one cached list. */
const SITE_LIST_KEY = ['sites', 'list'] as const;

const writableSites = (sites: readonly SiteListItem[]) =>
  sites.filter((site) => site.role !== 'viewer');

function errorMessage(body: unknown): string {
  const parsed = siteBlogErrorSchema.safeParse(body);
  return parsed.success ? parsed.data.error : 'Der Entwurf konnte nicht angelegt werden.';
}

export function PublishToBlogDialog({
  draft,
  onClose,
}: {
  draft: BlogArticleDraft;
  onClose: () => void;
}) {
  const dialogRef = useModalDialog<HTMLDivElement>(onClose);
  const navigate = useNavigate();
  const [chosenId, setChosenId] = useState<string | null>(null);

  const sitesQuery = useQuery({
    queryKey: SITE_LIST_KEY,
    queryFn: async () => {
      const res = await getContractsClient().sites.listSites();
      if (res.status !== 200) throw new Error('Deine Websites konnten nicht geladen werden.');
      return res.body;
    },
  });
  const sites = sitesQuery.data ? writableSites(sitesQuery.data.sites) : null;
  const site = sites?.find((s) => s.id === chosenId) ?? (sites?.length === 1 ? sites[0] : null);

  const create = useMutation({
    meta: { silent: true },
    mutationFn: async (target: SiteListItem) => {
      const res = await getContractsClient().siteBlog.createSitePost({
        params: { id: target.id },
        body: {
          title: draft.title.slice(0, SITE_POST_TITLE_MAX),
          excerpt: draft.excerpt,
          body: draft.body,
        },
      });
      if (res.status !== 201) throw new Error(errorMessage(res.body));
      return { target, post: res.body.post };
    },
    onSuccess: ({ target, post }) => {
      const dropped =
        draft.droppedImages === 1
          ? ' 1 Bild wurde nicht übernommen – füge es im Artikel hinzu.'
          : draft.droppedImages > 1
            ? ` ${draft.droppedImages} Bilder wurden nicht übernommen – füge sie im Artikel hinzu.`
            : '';
      void import('sonner').then(({ toast }) =>
        toast.success(
          `Entwurf im Blog von ${target.site_title || target.subdomain} angelegt.${dropped}`
        )
      );
      onClose();
      void navigate(`/sites/${encodeURIComponent(target.subdomain)}/blog/${post.id}`);
    },
  });

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blog-export-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-grey-900 p-5 shadow-xl"
      >
        <h2 id="blog-export-title" className="text-base font-semibold text-foreground mb-1">
          Als Blogbeitrag auf Website
        </h2>
        <p className="text-[0.8125rem] text-grey-500 mb-4">
          „{draft.title}“ wird als Entwurf im Blog angelegt. Titelbild, Kategorie und Kurzfassung
          prüfst du danach im Artikel und veröffentlichst ihn dort. Spätere Änderungen am Dokument
          landen nicht im Artikel.
        </p>

        {sitesQuery.isLoading && <p className="text-sm text-grey-500">Websites werden geladen …</p>}
        {sitesQuery.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {sitesQuery.error.message}
          </p>
        )}
        {sites?.length === 0 && (
          <p className="text-sm text-foreground">
            Du hast noch keine Website, auf der du schreiben darfst.{' '}
            <Link to="/sites/erstellen" className="underline">
              Website anlegen
            </Link>
          </p>
        )}
        {sites && sites.length > 1 && (
          <fieldset>
            <legend className="block text-[0.8125rem] font-medium text-foreground mb-2">
              Auf welcher Website?
            </legend>
            <div className="flex flex-col gap-1">
              {sites.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-foreground hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="blog-export-site"
                    value={s.id}
                    checked={site?.id === s.id}
                    onChange={() => setChosenId(s.id)}
                  />
                  <span className="flex-1">{s.site_title || s.subdomain}</span>
                  <span className="text-xs text-grey-500">{s.subdomain}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {sites?.length === 1 && site && (
          <p className="text-sm text-foreground">
            Website: <strong>{site.site_title || site.subdomain}</strong>
          </p>
        )}

        {create.isError && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
            {create.error.message}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-full px-4 py-2 text-sm text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            onClick={onClose}
          >
            Abbrechen
          </button>
          <button
            type="button"
            className="rounded-full bg-primary-600 px-4 py-2 text-sm text-white hover:bg-primary-600/90 disabled:opacity-50"
            disabled={!site || create.isPending}
            onClick={() => site && create.mutate(site)}
          >
            {create.isPending ? 'Wird angelegt …' : 'Entwurf anlegen'}
          </button>
        </div>
      </div>
    </div>
  );
}
