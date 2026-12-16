import {
  SITE_POST_AUTHOR_MAX,
  SITE_POST_CATEGORIES_MAX,
  SITE_POST_EXCERPT_MAX,
  SITE_POST_META_DESCRIPTION_MAX,
  SITE_POST_TAGS_MAX,
  SITE_POST_TITLE_MAX,
  type Site,
  type SitePost,
  type SiteRole,
  type SupportedLocale,
  sitePostSlugProblem,
} from '@gruenerator/contracts';
import { formatPostDate } from '@gruenerator/sites-design';
import { Button, Input, Label, Skeleton, Textarea, useAnnouncement } from '@gruenerator/ui';
import { lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { FiArrowLeft, FiExternalLink } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { ImageUpload } from '../components/editor/common/ImageUpload';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';
import { useSitesPaths } from '../SitesContext';

import { BlogApiError, useSitePost, useSitePostActions, useSiteTerms } from './blogApi';
import { TermPicker } from './TermPicker';
import { type ArticleSaveState, useArticleDraft } from './useArticleDraft';

const ArticleBodyEditor = lazy(() => import('./ArticleBodyEditor'));

const SAVE_LABELS: Record<ArticleSaveState, string> = {
  saved: 'Gespeichert',
  saving: 'Wird gespeichert …',
  unsaved: 'Nicht gespeichert',
  conflict: 'Woanders geändert',
  error: 'Speichern fehlgeschlagen',
};

interface ArticleEditorPageProps {
  site: Site;
  role: SiteRole;
  locale: SupportedLocale;
  publicOrigin: string | null;
  postId: string;
}

export function ArticleEditorPage({ postId, ...rest }: ArticleEditorPageProps) {
  const { data: post, isLoading, error, refetch } = useSitePost(rest.site.id, postId);
  const paths = useSitesPaths();
  const navigate = useNavigate();
  // Bumped by „Neu laden“ after a conflict: a fresh editor on the newest state.
  const [generation, setGeneration] = useState(0);
  const reload = async () => {
    await refetch();
    setGeneration((n) => n + 1);
  };
  if (isLoading) return <Skeleton className="m-lg h-96" />;
  if (error) return <LoadErrorState onRetry={() => void refetch()} />;
  if (!post) {
    return (
      <div role="alert" className="flex flex-col items-center gap-md p-lg text-center">
        <h2 className="m-0 text-lg">Artikel nicht gefunden</h2>
        <Button onClick={() => void navigate(paths.blog(rest.site.subdomain))}>
          Zu allen Artikeln
        </Button>
      </div>
    );
  }
  return (
    <ArticleEditor
      key={`${post.id}:${generation}`}
      post={post}
      onReload={() => void reload()}
      {...rest}
    />
  );
}

function ArticleEditor({
  site,
  role,
  locale,
  publicOrigin,
  post,
  onReload,
}: Omit<ArticleEditorPageProps, 'postId'> & { post: SitePost; onReload: () => void }) {
  const draft = useArticleDraft(site.id, post);
  const { fields, change, saved } = draft;
  const { publish, trash } = useSitePostActions(site.id);
  const { data: terms = [] } = useSiteTerms(site.id);
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [issues, setIssues] = useState<Record<string, string>>({});
  useAnnouncement(SAVE_LABELS[draft.state], 'polite');
  const ids = {
    title: useId(),
    body: useId(),
    slug: useId(),
    excerpt: useId(),
    author: useId(),
    meta: useId(),
    cover: useId(),
  };
  const readOnly = role === 'viewer' || draft.state === 'conflict';
  const isAdmin = role === 'admin';
  const published = saved.status === 'published';
  const publicUrl =
    publicOrigin && published ? `${publicOrigin}/${site.subdomain}/blog/${saved.slug}` : null;
  const slugProblem = sitePostSlugProblem(fields.slug);

  const runPublish = async (action: 'publish' | 'unpublish') => {
    const rev = await draft.settle();
    try {
      const next = await publish.mutateAsync({
        postId: post.id,
        body: { action, rev },
      });
      draft.accept(next);
      setIssues({});
      toast.success(action === 'publish' ? 'Artikel ist online' : 'Artikel ist offline');
    } catch (error) {
      if (error instanceof BlogApiError) {
        setIssues(Object.fromEntries(error.issues.map((issue) => [issue.field, issue.message])));
        toast.error('Nicht veröffentlicht', error.message);
      } else throw error;
    }
  };

  const runTrash = async () => {
    await trash.mutateAsync(post.id);
    toast.success(
      'Artikel im Papierkorb',
      'Unter „Papierkorb“ lässt er sich 30 Tage wiederherstellen.'
    );
    void navigate(paths.blog(site.subdomain));
  };

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-11 shrink-0 items-center gap-xs border-b border-grey-200 bg-background-pure px-xs dark:border-grey-700">
        <h1 className="sr-only">Artikel bearbeiten</h1>
        <Button variant="ghost" size="sm" onClick={() => void navigate(paths.blog(site.subdomain))}>
          <FiArrowLeft aria-hidden /> Alle Artikel
        </Button>
        <span className="truncate text-xs text-grey-600 dark:text-grey-400">
          {SAVE_LABELS[draft.state]}
        </span>
        <div className="ml-auto flex items-center gap-xs">
          {publicUrl && (
            <Button variant="ghost" size="sm" asChild>
              <a href={publicUrl} target="_blank" rel="noreferrer">
                Ansehen <FiExternalLink aria-hidden />
              </a>
            </Button>
          )}
          {isAdmin && (
            <Button
              size="sm"
              onClick={() => void runPublish('publish')}
              disabled={
                publish.isPending ||
                readOnly ||
                (published && !saved.hasUnpublishedChanges && draft.state === 'saved')
              }
            >
              {published ? (
                <>
                  <span className="max-sm:hidden">Änderungen veröffentlichen</span>
                  <span className="sm:hidden">Veröffentlichen</span>
                </>
              ) : (
                'Veröffentlichen'
              )}
            </Button>
          )}
        </div>
      </header>

      {draft.state === 'conflict' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-sm border-b border-yellow-300 bg-yellow-50 px-md py-sm text-sm dark:bg-yellow-950"
        >
          Jemand hat diesen Artikel inzwischen gespeichert. Deine letzten Änderungen sind nicht
          gespeichert.
          <Button size="sm" variant="outline" onClick={onReload}>
            Neu laden
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
        {/* Narrow: one scrolling column, the settings under the text. Wide: two that scroll. */}
        <main className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-md px-md py-lg">
            <div>
              <span id={ids.cover} className="mb-1.5 block text-sm font-medium">
                Titelbild
              </span>
              <ImageUpload
                value={fields.coverImage}
                onChange={(coverImage) => change({ coverImage })}
                aspectRatio="16 / 7"
                placeholder="Titelbild hinzufügen"
                disabled={readOnly}
                labelledBy={ids.cover}
              />
            </div>
            <div>
              <Label htmlFor={ids.title} className="sr-only">
                Titel
              </Label>
              <Textarea
                id={ids.title}
                value={fields.title}
                maxLength={SITE_POST_TITLE_MAX}
                rows={2}
                readOnly={readOnly}
                placeholder="Titel des Artikels"
                aria-invalid={Boolean(issues['title'])}
                onChange={(event) => change({ title: event.target.value.replace(/\n/g, ' ') })}
                className="resize-none border-none px-0 text-3xl font-bold shadow-none focus-visible:ring-0"
              />
              {issues['title'] && <p className="text-sm text-red-600">{issues['title']}</p>}
            </div>
            <Suspense fallback={<Skeleton className="h-96" />}>
              <ArticleBodyEditor
                initial={fields.body}
                onChange={(body) => change({ body })}
                id={ids.body}
                readOnly={readOnly}
              />
            </Suspense>
            {issues['body'] && <p className="text-sm text-red-600">{issues['body']}</p>}
          </div>
        </main>

        <aside
          aria-label="Einstellungen des Artikels"
          // pb-20: the app's floating Support button sits in the bottom corner.
          className="flex shrink-0 flex-col gap-md border-grey-200 bg-background-pure p-md pb-20 lg:w-80 lg:overflow-y-auto lg:border-l dark:border-grey-700"
        >
          <StatusLine post={saved} locale={locale} />
          <Setting
            id={ids.slug}
            label="Adresse"
            error={issues['slug'] ?? (fields.slug ? slugProblem : null)}
          >
            <div className="flex items-center gap-1 text-sm">
              <span className="shrink-0 text-grey-600 dark:text-grey-400">…/blog/</span>
              <Input
                id={ids.slug}
                value={fields.slug}
                readOnly={readOnly}
                onChange={(event) => change({ slug: event.target.value.toLowerCase() })}
              />
            </div>
          </Setting>
          <Setting
            id={ids.excerpt}
            label="Kurzfassung"
            hint="Steht in der Übersicht und unter dem Titel."
          >
            <Textarea
              id={ids.excerpt}
              value={fields.excerpt}
              maxLength={SITE_POST_EXCERPT_MAX}
              rows={3}
              readOnly={readOnly}
              onChange={(event) => change({ excerpt: event.target.value })}
            />
          </Setting>
          <TermPicker
            kind="category"
            label="Kategorien"
            value={fields.categories}
            onChange={(categories) => change({ categories })}
            known={terms.filter((term) => term.kind === 'category')}
            max={SITE_POST_CATEGORIES_MAX}
            disabled={readOnly}
          />
          <TermPicker
            kind="tag"
            label="Schlagwörter"
            value={fields.tags}
            onChange={(tags) => change({ tags })}
            known={terms.filter((term) => term.kind === 'tag')}
            max={SITE_POST_TAGS_MAX}
            disabled={readOnly}
          />
          <Setting id={ids.author} label="Autor*in">
            <Input
              id={ids.author}
              value={fields.authorName}
              maxLength={SITE_POST_AUTHOR_MAX}
              readOnly={readOnly}
              onChange={(event) => change({ authorName: event.target.value })}
            />
          </Setting>
          <Setting
            id={ids.meta}
            label="Beschreibung für Suchmaschinen"
            hint={`Leer lassen, dann gilt die Kurzfassung. Höchstens ${SITE_POST_META_DESCRIPTION_MAX} Zeichen.`}
          >
            <Textarea
              id={ids.meta}
              value={fields.metaDescription}
              maxLength={SITE_POST_META_DESCRIPTION_MAX}
              rows={3}
              readOnly={readOnly}
              onChange={(event) => change({ metaDescription: event.target.value })}
            />
          </Setting>
          {isAdmin && (
            <div className="mt-auto flex flex-col gap-xs border-t border-grey-200 pt-md dark:border-grey-700">
              {published && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void runPublish('unpublish')}
                  disabled={publish.isPending}
                >
                  Offline nehmen
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="text-red-700 dark:text-red-400"
                onClick={() => setConfirmTrash(true)}
              >
                In den Papierkorb
              </Button>
            </div>
          )}
        </aside>
      </div>
      <ConfirmAlert
        open={confirmTrash}
        onOpenChange={setConfirmTrash}
        title="Artikel in den Papierkorb?"
        description="Er ist dann nicht mehr online. Im Papierkorb lässt er sich 30 Tage lang als Entwurf wiederherstellen."
        confirmLabel="In den Papierkorb"
        onConfirm={() => void runTrash()}
      />
    </div>
  );
}

function StatusLine({ post, locale }: { post: SitePost; locale: SupportedLocale }) {
  const date = post.publishedAt ? formatPostDate(post.publishedAt, locale) : null;
  const text =
    post.status === 'published'
      ? post.hasUnpublishedChanges
        ? `Online seit ${date} · Änderungen noch nicht veröffentlicht`
        : `Online seit ${date}`
      : date
        ? `Offline · zuerst veröffentlicht am ${date}`
        : 'Entwurf · noch nie veröffentlicht';
  return <p className="m-0 rounded-md bg-grey-100 px-sm py-xs text-sm dark:bg-grey-800">{text}</p>;
}

function Setting({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </Label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-grey-600 dark:text-grey-400">{hint}</p>
      ) : null}
    </div>
  );
}
