/**
 * „Blog“ beside a document that is an article: its state on the Website, the fields the text
 * itself does not carry, preview and publishing. Loaded lazily by the docs editor, so it needs
 * no `SitesProvider` and nothing of the block editor.
 */
import {
  SITE_POST_AUTHOR_MAX,
  SITE_POST_CATEGORIES_MAX,
  SITE_POST_CHANGED_MESSAGE,
  SITE_POST_EXCERPT_MAX,
  SITE_POST_META_DESCRIPTION_MAX,
  SITE_POST_SLUG_MAX,
  SITE_POST_TAGS_MAX,
  sitePostSlugProblem,
  type ArticleNotice,
  type OwnedArticle,
  type SitePost,
  type SitePostFields,
  type SitePostOfDocument,
} from '@gruenerator/contracts';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  FieldError,
  Input,
  Textarea,
  toast as appToast,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { ImageUpload } from '../components/editor/common/ImageUpload';
import { PreviewDialog } from '../editor/PreviewDialog';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';

import {
  draftOf,
  inArticleOrder,
  updateDraft,
  useArticleDraftStore,
  type ArticleDraft,
  type EditableField,
} from './articleDrafts';
import { ArticlePreview } from './ArticlePreview';
import {
  BlogApiError,
  useSitePost,
  useSitePostActions,
  useSitePostPreview,
  useSiteTerms,
} from './blogApi';
import { TermPicker } from './TermPicker';
import { type BlogPanelRef, type FlushResult } from './usePostOfDocument';

const OFFLINE = 'Du bist gerade offline. Deine letzten Änderungen sind noch nicht angekommen.';
const UNREACHABLE = 'Der Text ist gerade nicht erreichbar. Versuch es gleich noch einmal.';
const SLOW = 'Deine letzten Änderungen sind noch nicht angekommen. Versuch es gleich noch einmal.';
const NOT_ARRIVED: Record<Exclude<FlushResult, 'ok'> | 'slow', string> = {
  offline: OFFLINE,
  'rename-failed':
    'Der neue Titel konnte nicht gespeichert werden. Benenne das Dokument noch einmal um.',
  slow: SLOW,
};
/** The editable fields of an article, as the panel's inputs hold them. */
function fieldsOf(post: SitePost): Pick<SitePostFields, EditableField> {
  return {
    slug: post.slug,
    excerpt: post.excerpt,
    coverImage: post.coverImage,
    authorName: post.authorName,
    metaDescription: post.metaDescription,
    categories: post.categories.map((term) => term.name),
    tags: post.tags.map((term) => term.name),
  };
}

/** How long publishing and the preview wait for the own changes. */
const WAIT_LIMIT_MS = 10_000;

const FIELD_LABELS: Record<EditableField, string> = {
  coverImage: 'Titelbild',
  excerpt: 'Kurzfassung',
  categories: 'Kategorien',
  tags: 'Schlagworte',
  slug: 'Adresse',
  authorName: 'Autor*in',
  metaDescription: 'Beschreibung für Suchmaschinen',
};
const MORE_FIELDS: readonly EditableField[] = ['slug', 'authorName', 'metaDescription'];

const NOTICES: Record<ArticleNotice, string> = {
  colors: 'Farben und Ausrichtung entfallen.',
  code: 'Durchgestrichenes und Code werden normaler Text.',
  lists: 'Checklisten und Aufklapplisten werden normale Listen.',
  media: 'Videos, Audio und Dateien entfallen.',
  foreign_images: 'Bilder mit fremder Adresse entfallen.',
  missing_alt: 'Mindestens ein Bild hat keinen Alt-Text.',
  mentions: 'Erwähnungen mit @ stehen öffentlich im Text.',
  link_editable: 'Das Dokument kann per Link bearbeitet werden.',
  own_links: 'Links auf Seiten im Grünerator entfallen, der Text bleibt.',
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface BlogPanelProps {
  postRef: BlogPanelRef;
  /** Resolves once the own changes of title and text have arrived, or says why they cannot. */
  flushDocument: () => Promise<FlushResult>;
  /** The person owns the document and may delete the article while it is a draft. */
  ownsDocument?: boolean;
  /** Brings the person to the title or the text of the document. */
  onJump?: (target: 'title' | 'body') => void;
  /** False where the document's title is not on the page (the app's native bar). */
  canJumpToTitle?: boolean;
}

export function BlogPanel({ postRef, ...props }: BlogPanelProps) {
  if (!('role' in postRef)) return <OwnedPanel article={postRef} />;
  return postRef.deleteOnly ? (
    <DeleteOnlyPanel postRef={postRef} />
  ) : (
    <ArticlePanel {...props} postRef={postRef} />
  );
}

function DeleteOnlyPanel({ postRef }: { postRef: SitePostOfDocument }) {
  const { siteId, postId, siteTitle } = postRef;
  const { data: post, isError, refetch } = useSitePost(siteId, postId);
  if (!post) {
    return <NoArticle failed={isError || post === null} onRetry={() => void refetch()} />;
  }
  return (
    <OwnedPanel
      article={{ siteId, postId, siteTitle, siteTrashed: false, status: post.status }}
      hasRole
    />
  );
}

/** What the server lets the document's owner delete. */
const ownerMayDelete = (article: OwnedArticle) => article.status === 'draft' || article.siteTrashed;

function OwnedPanel({ article, hasRole = false }: { article: OwnedArticle; hasRole?: boolean }) {
  return (
    <div className="flex flex-col gap-md p-md text-sm">
      <p className="m-0">
        Dieses Dokument ist ein Artikel auf „{article.siteTitle}“.
        {article.siteTrashed
          ? ' Diese Website liegt im Papierkorb.'
          : !hasRole && ' Auf dieser Website hast du keine Rechte mehr.'}
      </p>
      {ownerMayDelete(article) ? (
        <DeleteArticle siteId={article.siteId} postId={article.postId} />
      ) : (
        <p className="m-0">
          Solange der Artikel online ist, können ihn nur Admins der Website löschen.
        </p>
      )}
    </div>
  );
}

/**
 * „Artikel löschen“ for the document's owner where the server allows it, else nothing. The
 * dialog for a refused document delete shows it; load `postRef` as if without Websites access.
 */
export function DeleteDraftArticle({
  postRef,
  onDeleted,
}: {
  postRef: BlogPanelRef;
  onDeleted: () => void;
}) {
  const props = { siteId: postRef.siteId, postId: postRef.postId, onDeleted };
  if ('role' in postRef) return <DeleteIfDraft {...props} />;
  return ownerMayDelete(postRef) ? <DeleteArticle {...props} /> : null;
}

function DeleteIfDraft(props: { siteId: string; postId: string; onDeleted: () => void }) {
  const { data: post } = useSitePost(props.siteId, props.postId);
  return post?.status === 'draft' ? <DeleteArticle {...props} /> : null;
}

function DeleteArticle({
  siteId,
  postId,
  onDeleted,
}: {
  siteId: string;
  postId: string;
  onDeleted?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const { trash } = useSitePostActions(siteId, {
    onTrashed: () => {
      toast.success('Artikel im Papierkorb');
      onDeleted?.();
    },
  });
  return (
    <>
      <Button
        ref={trigger}
        variant="ghost"
        className="self-start text-destructive"
        onClick={() => setConfirm(true)}
      >
        Artikel löschen
      </Button>
      <ConfirmAlert
        open={confirm}
        onOpenChange={setConfirm}
        title="Artikel löschen?"
        description="Der Artikel liegt dann 30 Tage im Papierkorb. Das Dokument bleibt."
        confirmLabel="Artikel löschen"
        returnFocusRef={trigger}
        onConfirm={() => trash.mutate(postId)}
      />
    </>
  );
}

type PanelProps = Omit<BlogPanelProps, 'postRef'> & { postRef: SitePostOfDocument };

function ArticlePanel(props: PanelProps) {
  const { siteId, postId } = props.postRef;
  const { data: post, isError, refetch } = useSitePost(siteId, postId, { refetchOnFocus: true });
  if (!post) {
    return <NoArticle failed={isError || post === null} onRetry={() => void refetch()} />;
  }
  return <ArticleControls {...props} post={post} />;
}

function NoArticle({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-xs p-md text-sm">
      <p role="status" className="m-0">
        {failed ? 'Der Artikel ist gerade nicht erreichbar.' : 'Lädt …'}
      </p>
      {failed && <Retry onClick={onRetry} />}
    </div>
  );
}

function Retry({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" className="self-start" onClick={onClick}>
      Noch einmal versuchen
    </Button>
  );
}

function ArticleControls({
  postRef,
  flushDocument,
  ownsDocument = false,
  onJump,
  canJumpToTitle = true,
  post,
}: PanelProps & { post: SitePost }) {
  const { siteId, postId, role } = postRef;
  const canEdit = role !== 'viewer';
  const isAdmin = role === 'admin';
  const published = post.status === 'published';

  const fields = useArticleFields(siteId, postId, post);
  const preview = useSitePostPreview(siteId, postId);
  const { publish } = useSitePostActions(siteId);
  const [message, setMessage] = useState('');
  /** Why publishing was refused, until the article is read again. */
  const [refused, setRefused] = useState<{
    issues: { field: string; message: string }[];
    at: number;
  } | null>(null);
  const queryClient = useQueryClient();
  /** What the running action waits for; null while none runs. */
  const [waiting, setWaiting] = useState<string | null>(null);
  const running = useRef(false);
  const [showPreview, setShowPreview] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ field: EditableField } | null>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // A new request object each time, so a second jump to the same field focuses again.
  useEffect(() => {
    if (!focusRequest) return;
    const target = panel.current?.querySelector<HTMLElement>(
      `[data-blog-field="${focusRequest.field}"]`
    );
    const control = target?.matches('input, textarea')
      ? target
      : target?.querySelector<HTMLElement>('input, button');
    control?.focus();
  }, [focusRequest, moreOpen]);

  const focusField = (field: EditableField) => {
    if (MORE_FIELDS.includes(field)) setMoreOpen(true);
    setFocusRequest({ field });
  };

  /**
   * The own changes of title, text and fields have to be on the server before anything reads
   * it. A viewer has none.
   */
  const arrived = async () => {
    if (!canEdit) return true;
    let timer = 0;
    const limit = new Promise<'slow'>((resolve) => {
      timer = window.setTimeout(() => resolve('slow'), WAIT_LIMIT_MS);
    });
    const sent = async () => {
      const flushed = await flushDocument();
      if (flushed !== 'ok') return flushed;
      return (await fields.settle()) ?? ('ok' as const);
    };
    const result = await Promise.race([sent(), limit]);
    window.clearTimeout(timer);
    if (result === 'ok') return true;
    if (result === 'offline' || result === 'rename-failed' || result === 'slow') {
      setMessage(NOT_ARRIVED[result]);
    } else {
      setMessage(`Noch nicht gespeichert. Bitte prüf das Feld „${FIELD_LABELS[result]}“.`);
      focusField(result);
    }
    return false;
  };

  const run = async (label: string, action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setMessage('');
    setWaiting(label);
    try {
      await action();
    } finally {
      running.current = false;
      setWaiting(null);
    }
  };
  const SENDING = 'Deine letzten Änderungen werden übertragen …';

  const setStatus = (action: 'publish' | 'unpublish') =>
    run(action === 'publish' ? SENDING : 'Wird offline genommen …', async () => {
      setRefused(null);
      if (action === 'publish') {
        if (!(await arrived())) return;
        setWaiting('Wird veröffentlicht …');
      }
      try {
        await inArticleOrder(postId, () =>
          publish.mutateAsync({ postId, body: { action, rev: fields.saved().rev } })
        );
      } catch (error) {
        const refusal = error instanceof BlogApiError ? error : null;
        if (refusal?.changedElsewhere) {
          setMessage(SITE_POST_CHANGED_MESSAGE);
          await fields.reload();
        } else if (refusal?.issues.length) {
          setRefused({ issues: refusal.issues, at: preview.dataUpdatedAt });
          setMessage('Noch nicht veröffentlicht. Die Gründe stehen oben.');
        } else if (refusal?.status === 503) setMessage(UNREACHABLE);
        else setMessage('Das hat nicht geklappt. Versuch es gleich noch einmal.');
      }
    });

  const openPreview = () =>
    run(canEdit ? SENDING : 'Vorschau wird geladen …', async () => {
      if (!(await arrived())) return;
      setWaiting('Vorschau wird geladen …');
      // A read already under way may be older than what was just sent.
      await queryClient.cancelQueries({ queryKey: ['sites', 'blog', siteId, 'preview', postId] });
      const fresh = await preview.refetch();
      if (fresh.isError) setMessage(UNREACHABLE);
      else setShowPreview(true);
    });

  const jump = (field: string) => {
    if (field === 'slug') focusField('slug');
    else onJump?.(field === 'title' ? 'title' : 'body');
  };

  const problems =
    refused?.at === preview.dataUpdatedAt ? refused.issues : (preview.data?.problems ?? []);
  const hints = [
    ...(preview.data?.notices.map((notice) => NOTICES[notice]) ?? []),
    ...(post.excerpt.trim() ? [] : ['Kurzfassung fehlt.']),
    ...(post.coverImage ? [] : ['Titelbild fehlt.']),
    ...(post.categories.length > 0 ? [] : ['Kategorie fehlt.']),
  ];

  return (
    <div ref={panel} className="flex flex-col gap-md p-md text-sm text-foreground">
      <div>
        <p role="status" className="m-0 font-semibold">
          <span aria-hidden="true">● </span>
          <span>
            {!published
              ? 'Entwurf'
              : post.hasUnpublishedChanges
                ? 'Online · Änderungen noch nicht veröffentlicht'
                : 'Online'}
          </span>
        </p>
        <p className="m-0">{postRef.siteTitle}</p>
        {published && !postRef.sitePublished && (
          <p className="m-0 mt-xs rounded-md bg-grey-100 px-sm py-xs dark:bg-grey-800">
            Veröffentlichte Artikel sind erst zu sehen, wenn die Website online ist.
          </p>
        )}
      </div>

      <ArticleFieldList
        canEdit={canEdit}
        fields={fields}
        siteId={siteId}
        moreOpen={moreOpen}
        onMoreOpenChange={(open) => {
          setFocusRequest(null);
          setMoreOpen(open);
        }}
      />

      {canEdit && preview.isError && (
        <div className="flex flex-col gap-xs">
          <p className="m-0">{UNREACHABLE}</p>
          <Retry onClick={() => void preview.refetch()} />
        </div>
      )}
      {canEdit && problems.length > 0 && (
        <Listed title="Das verhindert das Veröffentlichen">
          {problems.map((problem) => (
            <li key={`${problem.field}-${problem.message}`}>
              {problem.message}{' '}
              {(problem.field !== 'title' || canJumpToTitle) && (
                <Button
                  variant="link"
                  className="h-auto min-h-6 p-0"
                  onClick={() => jump(problem.field)}
                >
                  Zum Feld
                  <span className="sr-only">
                    : {{ title: 'Titel', slug: 'Adresse' }[problem.field] ?? 'Text'}
                  </span>
                </Button>
              )}
            </li>
          ))}
        </Listed>
      )}
      {canEdit && hints.length > 0 && (
        <Listed title="Hinweise">
          {hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </Listed>
      )}

      <FieldError id="blog-panel-message">{message}</FieldError>
      {/* Always rendered, else it is not announced; `sr-only` takes no room while empty. */}
      <p role="status" className={waiting ? 'm-0' : 'sr-only'}>
        {waiting}
      </p>

      <div className="flex flex-col gap-xs">
        {canEdit && !isAdmin && <p className="m-0">Veröffentlichen können Admins der Website.</p>}
        <Button
          ref={previewButton}
          variant="outline"
          aria-busy={waiting !== null}
          onClick={() => void openPreview()}
        >
          Vorschau
        </Button>
        {isAdmin && (!published || post.hasUnpublishedChanges) && (
          <Button aria-busy={waiting !== null} onClick={() => void setStatus('publish')}>
            {published ? 'Aktualisieren' : 'Veröffentlichen'}
          </Button>
        )}
        {isAdmin && published && (
          <Button
            variant="outline"
            aria-busy={waiting !== null}
            onClick={() => void setStatus('unpublish')}
          >
            Offline nehmen
          </Button>
        )}
        {(isAdmin || (ownsDocument && !published)) && (
          <DeleteArticle siteId={siteId} postId={postId} />
        )}
      </div>

      <PreviewDialog
        open={showPreview}
        onOpenChange={setShowPreview}
        returnFocusRef={previewButton}
      >
        <ArticlePreview post={post} handle={postRef.subdomain} />
      </PreviewDialog>
    </div>
  );
}

function Listed({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="m-0 mb-xs text-sm font-semibold">
        {title}
      </h3>
      <ul className="m-0 flex list-disc flex-col gap-xxs ps-md">{children}</ul>
    </section>
  );
}

/** Panels showing an article right now; a failure elsewhere is said with a toast. */
const openPanels = new Map<string, number>();

/**
 * The article fields: each is saved by itself, one write after the other. An input whose saved
 * value somebody else has changed meanwhile stays in the field and waits for the person.
 */
function useArticleFields(siteId: string, postId: string, post: SitePost) {
  const queryClient = useQueryClient();
  const { update } = useSitePostActions(siteId);
  const { pending, errors } = useArticleDraftStore((state) => draftOf(state.drafts, postId));
  const key = ['sites', 'blog', siteId, 'post', postId];
  // The cache, not the render: a write that just answered has already moved `rev` on.
  const saved = () => queryClient.getQueryData<SitePost>(key) ?? post;
  const reload = () => queryClient.invalidateQueries({ queryKey: key });

  const current = () => draftOf(useArticleDraftStore.getState().drafts, postId);
  const setPending = (next: ArticleDraft['pending']) =>
    updateDraft(postId, (draft) => ({ ...draft, pending: next }));
  const setError = (field: EditableField, text: string | undefined) =>
    updateDraft(postId, (draft) => ({ ...draft, errors: { ...draft.errors, [field]: text } }));
  const sayIfClosed = (field: EditableField) => {
    if (openPanels.get(postId)) return;
    appToast.error(
      `„${FIELD_LABELS[field]}“ wurde nicht gespeichert. Öffne den Bereich „Blog“, um es noch einmal zu versuchen.`
    );
  };
  const fail = (field: EditableField, text: string) => {
    setError(field, text);
    sayIfClosed(field);
  };
  const forget = (field: EditableField) => {
    const { [field]: _done, ...rest } = current().pending;
    setPending(rest);
    setError(field, undefined);
  };

  const write = async (field: EditableField): Promise<boolean> => {
    const input = current().pending[field];
    if (!input) return true;
    const stored = fieldsOf(saved())[field];
    if (same(input.value, stored)) {
      forget(field);
      return true;
    }
    if (!same(input.base, stored)) {
      fail(field, SITE_POST_CHANGED_MESSAGE);
      return false;
    }
    // The field itself says what is wrong with the address.
    if (field === 'slug' && input.value && sitePostSlugProblem(input.value as string)) {
      sayIfClosed(field);
      return false;
    }
    try {
      await update.mutateAsync({ postId, body: { rev: saved().rev, [field]: input.value } });
    } catch (error) {
      if (error instanceof BlogApiError && error.changedElsewhere) {
        fail(field, SITE_POST_CHANGED_MESSAGE);
        await reload();
      } else {
        const issue = error instanceof BlogApiError ? error.issues[0]?.message : undefined;
        fail(field, issue ?? 'Speichern ging nicht. Versuch es noch einmal.');
      }
      return false;
    }
    // Typed on while the write ran: that is a new input on top of this one.
    if (current().pending[field] === input) forget(field);
    return true;
  };

  const save = (field: EditableField) => inArticleOrder(postId, () => write(field));

  const change = <K extends EditableField>(field: K, value: SitePostFields[K]) => {
    const base = current().pending[field]?.base ?? fieldsOf(saved())[field];
    setPending({ ...current().pending, [field]: { value, base } });
  };

  // Closed without leaving a field: its input is saved anyway.
  const saveRest = useRef(() => {});
  useEffect(() => {
    saveRest.current = () => {
      for (const field of Object.keys(current().pending) as EditableField[]) {
        void inArticleOrder(postId, async () => current().errors[field] || write(field));
      }
    };
  });
  useEffect(() => {
    openPanels.set(postId, (openPanels.get(postId) ?? 0) + 1);
    return () => {
      openPanels.set(postId, (openPanels.get(postId) ?? 1) - 1);
      saveRest.current();
    };
  }, [postId]);

  return {
    saved,
    reload,
    errors,
    change,
    save,
    value: <K extends EditableField>(field: K): SitePostFields[K] =>
      (pending[field]?.value ?? fieldsOf(post)[field]) as SitePostFields[K],
    /** The stored value where it is not the one the person's input started from. */
    foreign: <K extends EditableField>(field: K): SitePostFields[K] | null => {
      const input = pending[field];
      const stored = fieldsOf(post)[field];
      return input && errors[field] && !same(input.base, stored) ? stored : null;
    },
    /** The person read the other value and keeps theirs. */
    overwrite: (field: EditableField) => {
      const input = current().pending[field];
      if (!input) return;
      setPending({ ...current().pending, [field]: { ...input, base: fieldsOf(saved())[field] } });
      setError(field, undefined);
      void save(field);
    },
    /** Saves what is still open; answers a field whose input could not be saved. */
    settle: async (): Promise<EditableField | null> => {
      const open = Object.keys(current().pending) as EditableField[];
      await Promise.all(open.map(save));
      const left = Object.keys(current().pending) as EditableField[];
      return left.find((field) => current().errors[field]) ?? left[0] ?? null;
    },
  };
}

type ArticleFields = ReturnType<typeof useArticleFields>;

function ArticleFieldList({
  canEdit,
  fields,
  siteId,
  moreOpen,
  onMoreOpenChange,
}: {
  canEdit: boolean;
  fields: ArticleFields;
  siteId: string;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const terms = useSiteTerms(siteId).data ?? [];
  const slug = fields.value('slug');
  const slugProblem = slug ? sitePostSlugProblem(slug) : null;

  if (!canEdit) {
    const rows: [string, string][] = [
      ['Kurzfassung', fields.value('excerpt')],
      ['Kategorien', fields.value('categories').join(', ')],
      ['Schlagworte', fields.value('tags').join(', ')],
      ['Adresse', slug],
      ['Autor*in', fields.value('authorName')],
      ['Beschreibung für Suchmaschinen', fields.value('metaDescription')],
    ];
    return (
      <dl className="m-0 flex flex-col gap-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="font-medium">{label}</dt>
            <dd className="m-0 break-words">{value || '–'}</dd>
          </div>
        ))}
      </dl>
    );
  }

  const describe = (field: EditableField) => ({
    'aria-invalid': !!fields.errors[field],
    'aria-describedby': fields.errors[field] ? `${id}-${field}-error` : undefined,
    onBlur: () => void fields.save(field),
  });
  const outcome = (field: EditableField) => {
    const other = fields.foreign(field);
    return (
      <>
        <FieldError id={`${id}-${field}-error`}>{fields.errors[field]}</FieldError>
        {other !== null && (
          <div className="mt-xxs">
            <p className="m-0 break-words">
              {field === 'coverImage'
                ? 'Gespeichert ist ein anderes Bild.'
                : `Gespeichert ist: ${[other].flat().join(', ') || '–'}`}
            </p>
            <Button variant="link" className="h-auto p-0" onClick={() => fields.overwrite(field)}>
              Meine Eingabe speichern
            </Button>
          </div>
        )}
      </>
    );
  };
  const choose = <K extends 'coverImage' | 'categories' | 'tags'>(
    field: K,
    value: SitePostFields[K]
  ) => {
    fields.change(field, value);
    void fields.save(field);
  };
  const label = 'mb-1.5 block font-medium';

  return (
    <div className="flex flex-col gap-md">
      <div data-blog-field="coverImage">
        <p id={`${id}-cover`} className={`m-0 ${label}`}>
          Titelbild
        </p>
        <ImageUpload
          value={fields.value('coverImage')}
          onChange={(url) => choose('coverImage', url)}
          aspectRatio="16 / 7"
          placeholder="Titelbild hinzufügen"
          labelledBy={`${id}-cover`}
        />
        {outcome('coverImage')}
      </div>
      <div>
        <label htmlFor={`${id}-excerpt`} className={label}>
          Kurzfassung
        </label>
        <Textarea
          id={`${id}-excerpt`}
          data-blog-field="excerpt"
          rows={3}
          maxLength={SITE_POST_EXCERPT_MAX}
          value={fields.value('excerpt')}
          onChange={(event) => fields.change('excerpt', event.target.value)}
          {...describe('excerpt')}
        />
        {outcome('excerpt')}
      </div>
      <div data-blog-field="categories">
        <TermPicker
          kind="category"
          label="Kategorien"
          value={fields.value('categories')}
          onChange={(names) => choose('categories', names)}
          known={terms.filter((term) => term.kind === 'category')}
          max={SITE_POST_CATEGORIES_MAX}
        />
        {outcome('categories')}
      </div>
      <div data-blog-field="tags">
        <TermPicker
          kind="tag"
          label="Schlagworte"
          value={fields.value('tags')}
          onChange={(names) => choose('tags', names)}
          known={terms.filter((term) => term.kind === 'tag')}
          max={SITE_POST_TAGS_MAX}
        />
        {outcome('tags')}
      </div>
      <Collapsible open={moreOpen} onOpenChange={onMoreOpenChange}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="self-start px-0">
            <span aria-hidden="true">{moreOpen ? '▾' : '▸'}</span> Mehr
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-md pt-sm">
          <div>
            <label htmlFor={`${id}-slug`} className={label}>
              Adresse
            </label>
            <Input
              data-blog-field="slug"
              id={`${id}-slug`}
              maxLength={SITE_POST_SLUG_MAX}
              value={slug}
              onChange={(event) => fields.change('slug', event.target.value.toLowerCase())}
              {...describe('slug')}
              aria-invalid={!!(fields.errors.slug || slugProblem)}
              aria-describedby={
                fields.errors.slug || slugProblem ? `${id}-slug-error` : `${id}-slug-hint`
              }
            />
            {slugProblem && !fields.errors.slug ? (
              <FieldError id={`${id}-slug-error`}>{slugProblem}</FieldError>
            ) : (
              <>
                <p id={`${id}-slug-hint`} className="m-0 mt-xxs">
                  …/blog/{slug || '(aus dem Titel)'}
                </p>
                {outcome('slug')}
              </>
            )}
          </div>
          <div>
            <label htmlFor={`${id}-author`} className={label}>
              Autor*in
            </label>
            <Input
              id={`${id}-author`}
              data-blog-field="authorName"
              maxLength={SITE_POST_AUTHOR_MAX}
              value={fields.value('authorName')}
              onChange={(event) => fields.change('authorName', event.target.value)}
              {...describe('authorName')}
            />
            {outcome('authorName')}
          </div>
          <div>
            <label htmlFor={`${id}-meta`} className={label}>
              Beschreibung für Suchmaschinen
            </label>
            <Textarea
              id={`${id}-meta`}
              data-blog-field="metaDescription"
              rows={2}
              maxLength={SITE_POST_META_DESCRIPTION_MAX}
              value={fields.value('metaDescription')}
              onChange={(event) => fields.change('metaDescription', event.target.value)}
              {...describe('metaDescription')}
            />
            {outcome('metaDescription')}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
