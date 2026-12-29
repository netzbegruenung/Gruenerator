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
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { ImageUpload } from '../components/editor/common/ImageUpload';
import { PreviewDialog } from '../editor/PreviewDialog';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';

import { ArticlePreview } from './ArticlePreview';
import {
  BlogApiError,
  useSitePost,
  useSitePostActions,
  useSitePostPreview,
  useSiteTerms,
} from './blogApi';
import { publishCheck } from './publishCheck';
import { TermPicker } from './TermPicker';
import { fieldsOf } from './useArticleDraft';
import { postOfDocumentKey, type BlogPanelRef } from './usePostOfDocument';

const OFFLINE = 'Du bist gerade offline. Deine letzten Änderungen sind noch nicht angekommen.';
const UNREACHABLE = 'Der Text ist gerade nicht erreichbar. Versuch es gleich noch einmal.';

const NOTICES: Record<ArticleNotice, string> = {
  colors: 'Farben und Ausrichtung entfallen.',
  code: 'Durchgestrichenes und Code werden normaler Text.',
  lists: 'Checklisten und Aufklapplisten werden normale Listen.',
  media: 'Videos, Audio und Dateien entfallen.',
  foreign_images: 'Bilder mit fremder Adresse entfallen.',
  missing_alt: 'Mindestens ein Bild hat keinen Alt-Text.',
  mentions: 'Erwähnungen mit @ stehen öffentlich im Text.',
  link_editable: 'Das Dokument kann per Link bearbeitet werden.',
};

type EditableField =
  'coverImage' | 'excerpt' | 'categories' | 'tags' | 'slug' | 'authorName' | 'metaDescription';

/** An input not saved yet, with the saved value it started from. */
interface Pending<T> {
  value: T;
  base: T;
}
type PendingFields = { [K in EditableField]?: Pending<SitePostFields[K]> };
type FieldErrors = Partial<Record<EditableField, string>>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface BlogPanelProps {
  documentId: string;
  postRef: BlogPanelRef;
  /** Resolves once the own changes of title and text have arrived; false while offline. */
  flushDocument: () => Promise<boolean>;
  /** The person owns the document and may delete the article while it is a draft. */
  ownsDocument?: boolean;
  /** Brings the person to the title or the text of the document. */
  onJump?: (target: 'title' | 'body') => void;
}

export function BlogPanel({ postRef, ...props }: BlogPanelProps) {
  return 'role' in postRef ? (
    <ArticlePanel {...props} postRef={postRef} />
  ) : (
    <OwnedPanel documentId={props.documentId} article={postRef} />
  );
}

function OwnedPanel({ documentId, article }: { documentId: string; article: OwnedArticle }) {
  return (
    <div className="flex flex-col gap-md p-md text-sm">
      <p className="m-0">
        Dieses Dokument ist ein Artikel auf „{article.siteTitle}“. Auf dieser Website hast du keine
        Rechte mehr.
      </p>
      {article.status === 'draft' ? (
        <DeleteArticle documentId={documentId} siteId={article.siteId} postId={article.postId} />
      ) : (
        <p className="m-0">
          Solange der Artikel online ist, können ihn nur Admins der Website löschen.
        </p>
      )}
    </div>
  );
}

function DeleteArticle({
  documentId,
  siteId,
  postId,
}: {
  documentId: string;
  siteId: string;
  postId: string;
}) {
  const [confirm, setConfirm] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { trash } = useSitePostActions(siteId);
  const queryClient = useQueryClient();
  const toast = useToast();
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
        onConfirm={() =>
          trash.mutate(postId, {
            onSuccess: () => {
              toast.success('Artikel im Papierkorb');
              void queryClient.invalidateQueries({ queryKey: postOfDocumentKey(documentId) });
            },
          })
        }
      />
    </>
  );
}

type PanelProps = Omit<BlogPanelProps, 'postRef'> & { postRef: SitePostOfDocument };

function ArticlePanel(props: PanelProps) {
  const { data: post, isError } = useSitePost(props.postRef.siteId, props.postRef.postId);
  if (!post) {
    return (
      <p role="status" className="m-0 p-md text-sm">
        {isError || post === null ? 'Der Artikel ist gerade nicht erreichbar.' : 'Lädt …'}
      </p>
    );
  }
  return <ArticleControls {...props} post={post} />;
}

function ArticleControls({
  documentId,
  postRef,
  flushDocument,
  ownsDocument = false,
  onJump,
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
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [problemJumps, setProblemJumps] = useState(0);
  const focusSlug = useRef(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  const slugInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusSlug.current || !moreOpen) return;
    slugInput.current?.focus();
    focusSlug.current = false;
  }, [moreOpen, problemJumps]);

  /** The own field writes and the document have to be on the server before anything reads it. */
  const arrived = async () => {
    setMessage('');
    if (!(await flushDocument())) {
      setMessage(OFFLINE);
      return false;
    }
    return fields.settle();
  };

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (action: 'publish' | 'unpublish') =>
    run(async () => {
      setRefused(null);
      if (action === 'publish' && !(await arrived())) return;
      try {
        await publish.mutateAsync({ postId, body: { action, rev: fields.saved().rev } });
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
    run(async () => {
      if (!(await arrived())) return;
      void preview.refetch();
      setShowPreview(true);
    });

  const jump = (field: string) => {
    if (field === 'slug') {
      setMoreOpen(true);
      focusSlug.current = true;
      // Also when „Mehr“ is open already.
      setProblemJumps((count) => count + 1);
    } else onJump?.(field === 'title' ? 'title' : 'body');
  };

  const problems =
    refused?.at === preview.dataUpdatedAt ? refused.issues : (preview.data?.problems ?? []);
  const hints = [
    ...(preview.data?.notices.map((notice) => NOTICES[notice]) ?? []),
    ...publishCheck(fieldsOf(post))
      .advised.filter((item) => item.target !== 'alt' && !item.ok)
      .map((item) => `${item.missing} fehlt.`),
  ];

  return (
    <div className="flex flex-col gap-md p-md text-sm text-foreground">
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
      </div>

      <ArticleFieldList
        canEdit={canEdit}
        fields={fields}
        siteId={siteId}
        moreOpen={moreOpen}
        onMoreOpenChange={setMoreOpen}
        slugInput={slugInput}
      />

      {canEdit && preview.isError && <p className="m-0">{UNREACHABLE}</p>}
      {canEdit && problems.length > 0 && (
        <Listed title="Das verhindert das Veröffentlichen">
          {problems.map((problem) => (
            <li key={`${problem.field}-${problem.message}`}>
              {problem.message}{' '}
              <Button variant="link" className="h-auto p-0" onClick={() => jump(problem.field)}>
                Zum Feld
                <span className="sr-only">
                  : {{ title: 'Titel', slug: 'Adresse' }[problem.field] ?? 'Text'}
                </span>
              </Button>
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

      <div className="flex flex-col gap-xs">
        <Button
          ref={previewButton}
          variant="outline"
          aria-busy={busy}
          onClick={() => void openPreview()}
        >
          Vorschau
        </Button>
        {isAdmin && (!published || post.hasUnpublishedChanges) && (
          <Button aria-busy={busy} onClick={() => void setStatus('publish')}>
            {published ? 'Aktualisieren' : 'Veröffentlichen'}
          </Button>
        )}
        {isAdmin && published && (
          <Button variant="outline" aria-busy={busy} onClick={() => void setStatus('unpublish')}>
            Offline nehmen
          </Button>
        )}
        {(isAdmin || (ownsDocument && !published)) && (
          <DeleteArticle documentId={documentId} siteId={siteId} postId={postId} />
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

/**
 * The article fields: each is saved by itself, one write after the other. An input whose saved
 * value somebody else has changed meanwhile stays in the field and waits for the person.
 */
function useArticleFields(siteId: string, postId: string, post: SitePost) {
  const queryClient = useQueryClient();
  const { update } = useSitePostActions(siteId);
  const [pending, setPending] = useState<PendingFields>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const pendingRef = useRef(pending);
  const chain = useRef(Promise.resolve(true));
  const key = ['sites', 'blog', siteId, 'post', postId];
  // The cache, not the render: a write that just answered has already moved `rev` on.
  const saved = () => queryClient.getQueryData<SitePost>(key) ?? post;
  const reload = () => queryClient.invalidateQueries({ queryKey: key });

  const store = (next: PendingFields) => {
    pendingRef.current = next;
    setPending(next);
  };
  const fail = (field: EditableField, text: string | undefined) =>
    setErrors((current) => ({ ...current, [field]: text }));
  const forget = (field: EditableField) => {
    const { [field]: _done, ...rest } = pendingRef.current;
    store(rest);
    fail(field, undefined);
  };

  const write = async (field: EditableField): Promise<boolean> => {
    const input = pendingRef.current[field];
    if (!input) return true;
    const current = fieldsOf(saved())[field];
    if (same(input.value, current)) {
      forget(field);
      return true;
    }
    if (!same(input.base, current)) {
      fail(field, SITE_POST_CHANGED_MESSAGE);
      return false;
    }
    if (field === 'slug' && input.value && sitePostSlugProblem(input.value as string)) {
      return false;
    }
    try {
      await update.mutateAsync({ postId, body: { rev: saved().rev, [field]: input.value } });
    } catch (error) {
      // Never rethrown: a rejected chain would swallow every later write.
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
    if (pendingRef.current[field] === input) forget(field);
    return true;
  };

  const save = (field: EditableField) => {
    chain.current = chain.current.then(() => write(field));
    return chain.current;
  };

  const change = <K extends EditableField>(field: K, value: SitePostFields[K]) => {
    const base = pendingRef.current[field]?.base ?? fieldsOf(saved())[field];
    store({ ...pendingRef.current, [field]: { value, base } });
  };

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
      const current = fieldsOf(post)[field];
      return input && errors[field] && !same(input.base, current) ? current : null;
    },
    /** The person read the other value and keeps theirs. */
    overwrite: (field: EditableField) => {
      const input = pendingRef.current[field];
      if (!input) return;
      store({ ...pendingRef.current, [field]: { ...input, base: fieldsOf(saved())[field] } });
      fail(field, undefined);
      void save(field);
    },
    /** Saves what is still open; false while an input could not be saved. */
    settle: async () => {
      for (const field of Object.keys(pendingRef.current) as EditableField[]) void save(field);
      await chain.current;
      return Object.keys(pendingRef.current).length === 0;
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
  slugInput,
}: {
  canEdit: boolean;
  fields: ArticleFields;
  siteId: string;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  slugInput: React.RefObject<HTMLInputElement | null>;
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
      <div>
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
          rows={3}
          maxLength={SITE_POST_EXCERPT_MAX}
          value={fields.value('excerpt')}
          onChange={(event) => fields.change('excerpt', event.target.value)}
          {...describe('excerpt')}
        />
        {outcome('excerpt')}
      </div>
      <div>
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
      <div>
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
              ref={slugInput}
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
