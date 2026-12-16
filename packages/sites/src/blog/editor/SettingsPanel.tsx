/**
 * The sidebar right of the text: „Artikel“ (everything about the article), „Block“ (the block
 * with the cursor) and, before publishing, the check „Bereit zum Veröffentlichen?“.
 */
import {
  isUnsplashPhotoUrl,
  SITE_POST_AUTHOR_MAX,
  SITE_POST_CATEGORIES_MAX,
  SITE_POST_EXCERPT_MAX,
  SITE_POST_IMAGE_ALT_MAX,
  SITE_POST_IMAGE_CREDIT_MAX,
  SITE_POST_META_DESCRIPTION_MAX,
  SITE_POST_TAGS_MAX,
  type SitePost,
  type SitePostFields,
  type SiteTerm,
  type SupportedLocale,
  sitePostSlugProblem,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { formatPostDate } from '@gruenerator/sites-design';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type Editor, useEditorState } from '@tiptap/react';
import { type ReactNode, useId } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiCheck,
  FiChevronDown,
  FiCopy,
  FiTrash2,
  FiX,
} from 'react-icons/fi';

import { useUnsplashCredits } from '../../components/media/unsplashCredits';
import { TermPicker } from '../TermPicker';

import { ARTICLE_BLOCKS, blockOf } from './articleBlocks';
import {
  currentBlock,
  deleteBlock,
  duplicateBlock,
  moveBlock,
  setBlockAttrs,
} from './blockCommands';
import { type CheckTarget, publishCheck } from './publishCheck';

export type SideView = 'article' | 'block' | 'ki' | 'check';

interface ArticleProps {
  fields: SitePostFields;
  change: (patch: Partial<SitePostFields>) => void;
  saved: SitePost;
  terms: SiteTerm[];
  locale: SupportedLocale;
  readOnly: boolean;
  isAdmin: boolean;
  issues: Record<string, string>;
  publicSlugPrefix: string;
  onUnpublish: () => void;
  onTrash: () => void;
  publishing: boolean;
}

function Field({
  label,
  hint,
  error,
  children,
  id,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  id: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 mb-0 text-xs text-red-700 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 mb-0 text-xs text-grey-600 dark:text-grey-400">{hint}</p>
      ) : null}
    </div>
  );
}

function Section({
  title,
  open,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="article-details" open={open}>
      <summary>
        <span>{title}</span>
        <FiChevronDown aria-hidden className="size-[18px] text-muted-foreground" />
      </summary>
      <div className="flex flex-col gap-md px-5 pb-5">{children}</div>
    </details>
  );
}

function statusOf(post: SitePost, locale: SupportedLocale): { title: string; sub: string } {
  const date = post.publishedAt ? formatPostDate(post.publishedAt, locale) : null;
  if (post.status === 'published') {
    return {
      title: 'Online',
      sub: post.hasUnpublishedChanges
        ? `Seit ${date} · Änderungen noch nicht veröffentlicht`
        : `Seit ${date}`,
    };
  }
  return {
    title: 'Offline',
    sub: date ? `Zuerst veröffentlicht am ${date}` : 'Entwurf · nur ihr seht den Artikel',
  };
}

/**
 * „Artikel“ shows what every article needs; the rest waits under „Erweitert“. „Online stellen“
 * is the publish button in the top bar, with its check.
 */
export function ArticleTab(props: ArticleProps) {
  const { fields, change, readOnly, issues } = props;
  const ids = { excerpt: useId(), author: useId(), slug: useId(), meta: useId() };
  const status = statusOf(props.saved, props.locale);
  const slugProblem = fields.slug ? sitePostSlugProblem(fields.slug) : null;
  const preview = fields.excerpt.trim() || fields.metaDescription.trim();
  const online = props.saved.status === 'published';
  return (
    <div>
      <div className="flex items-center justify-between gap-sm border-b border-grey-200 px-5 py-md dark:border-grey-700">
        <div>
          <p className="m-0 font-bold">{status.title}</p>
          <p className="m-0 text-sm text-grey-600 dark:text-grey-400">{status.sub}</p>
        </div>
        {online && props.isAdmin && !readOnly && (
          <button
            type="button"
            className="article-text-button is-brand shrink-0 whitespace-nowrap"
            disabled={props.publishing}
            onClick={props.onUnpublish}
          >
            Offline nehmen
          </button>
        )}
      </div>
      <div className="flex flex-col gap-md border-b border-grey-200 px-5 py-5 dark:border-grey-700">
        <Field
          id={ids.excerpt}
          label="Kurzfassung"
          hint={
            <span className="flex justify-between gap-sm">
              <span>Steht in der Übersicht und unter dem Titel.</span>
              <span className="whitespace-nowrap">{`${fields.excerpt.length} / ${SITE_POST_EXCERPT_MAX}`}</span>
            </span>
          }
        >
          <textarea
            id={ids.excerpt}
            data-check="excerpt"
            className="article-field resize-none"
            rows={3}
            placeholder="Worum geht es in ein bis zwei Sätzen?"
            value={fields.excerpt}
            maxLength={SITE_POST_EXCERPT_MAX}
            readOnly={readOnly}
            onChange={(event) => change({ excerpt: event.target.value })}
          />
        </Field>
        <div data-check="terms">
          <TermPicker
            kind="category"
            label="Kategorien"
            value={fields.categories}
            onChange={(categories) => change({ categories })}
            known={props.terms.filter((term) => term.kind === 'category')}
            max={SITE_POST_CATEGORIES_MAX}
            disabled={readOnly}
          />
        </div>
      </div>
      <Section title="Erweitert" open={Boolean(issues['slug'])}>
        <Field id={ids.author} label="Autor*in">
          <input
            id={ids.author}
            className="article-field"
            placeholder="Name eintragen"
            value={fields.authorName}
            maxLength={SITE_POST_AUTHOR_MAX}
            readOnly={readOnly}
            onChange={(event) => change({ authorName: event.target.value })}
          />
        </Field>
        <TermPicker
          kind="tag"
          label="Schlagwörter"
          value={fields.tags}
          onChange={(tags) => change({ tags })}
          known={props.terms.filter((term) => term.kind === 'tag')}
          max={SITE_POST_TAGS_MAX}
          disabled={readOnly}
        />
        <Field id={ids.slug} label="Adresse" error={issues['slug'] ?? slugProblem}>
          <div className="flex items-center gap-1 text-sm">
            <span className="shrink-0 text-grey-600 dark:text-grey-400">…/blog/</span>
            <input
              id={ids.slug}
              data-check="slug"
              className="article-field"
              value={fields.slug}
              readOnly={readOnly}
              onChange={(event) => change({ slug: event.target.value.toLowerCase() })}
            />
          </div>
        </Field>
        <div>
          <p className="mt-0 mb-1.5 text-sm font-bold">So sieht es bei Suchmaschinen aus</p>
          <div className="rounded-xl border border-grey-200 p-3.5 dark:border-grey-700">
            <p className="m-0 text-xs break-all text-grey-600 dark:text-grey-400">
              {`${props.publicSlugPrefix}/blog/${fields.slug || '…'}`}
            </p>
            <p className="my-1 text-[17px] leading-snug text-[#1a3f8f] dark:text-[#9db7f0]">
              {fields.title || 'Ohne Titel'}
            </p>
            <p className="m-0 text-sm text-grey-700 dark:text-grey-300">
              {preview || 'Ohne Kurzfassung zeigen Suchmaschinen einen Ausschnitt aus dem Text.'}
            </p>
          </div>
        </div>
        <Field
          id={ids.meta}
          label="Eigene Beschreibung"
          hint={`Leer lassen, dann gilt die Kurzfassung. Höchstens ${SITE_POST_META_DESCRIPTION_MAX} Zeichen.`}
        >
          <textarea
            id={ids.meta}
            className="article-field resize-none"
            rows={2}
            value={fields.metaDescription}
            maxLength={SITE_POST_META_DESCRIPTION_MAX}
            readOnly={readOnly}
            onChange={(event) => change({ metaDescription: event.target.value })}
          />
        </Field>
      </Section>
      {props.isAdmin && !readOnly && (
        <div className="px-5 py-md">
          <button type="button" className="article-menu-item is-danger" onClick={props.onTrash}>
            In den Papierkorb
          </button>
        </div>
      )}
    </div>
  );
}

function Segments<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mt-0 mb-1.5 text-sm font-bold">{label}</p>
      <div className="article-segments">
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={option.value === value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * „Block“: only what the text itself does not show. Caption and the speaker of a quote are typed
 * right under the block, so they are not repeated here.
 */
export function BlockTab({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const ids = { alt: useId(), credit: useId() };
  const block = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const current = currentBlock(e);
      if (!current) return null;
      return {
        pos: current.pos,
        index: current.index,
        count: current.count,
        type: current.node.type.name,
        attrs: { ...current.node.attrs },
        kind: blockOf(current.node).id,
      };
    },
  });
  const src = text(block?.attrs['src']);
  const fromUnsplash = isUnsplashPhotoUrl(src);
  const credits = useUnsplashCredits(fromUnsplash ? [src] : []);
  if (!block) {
    return <p className="m-0 px-5 py-6">Setz den Cursor in einen Block, um ihn einzustellen.</p>;
  }
  const kind = ARTICLE_BLOCKS.find((entry) => entry.id === block.kind)!;
  const Icon = kind.icon;
  const set = (patch: Record<string, unknown>) => setBlockAttrs(editor, block.pos, patch);
  const heading = (
    <>
      <Icon aria-hidden className="size-[22px] shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="font-bold">{kind.name}</span>
    </>
  );
  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex items-center justify-between gap-sm">
        {kind.convertible && !readOnly ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`${kind.name}, umwandeln in`}
                className="-ml-2 flex items-center gap-sm rounded-md px-2 py-1 hover:bg-grey-100 dark:hover:bg-grey-800"
              >
                {heading}
                <FiChevronDown aria-hidden className="size-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {ARTICLE_BLOCKS.filter((entry) => entry.convertible).map((entry) => {
                const EntryIcon = entry.icon;
                return (
                  <DropdownMenuItem key={entry.id} onSelect={() => entry.convert?.(editor)}>
                    <EntryIcon aria-hidden />
                    {entry.name}
                    {entry.id === kind.id && <FiCheck aria-hidden className="ml-auto" />}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <p className="m-0 flex items-center gap-sm">{heading}</p>
        )}
        {!readOnly && (
          <div role="group" aria-label="Block" className="flex">
            <IconAction
              label="Nach oben (Alt+↑)"
              disabled={block.index === 0}
              onClick={() => moveBlock(editor, -1)}
            >
              <FiArrowUp />
            </IconAction>
            <IconAction
              label="Nach unten (Alt+↓)"
              disabled={block.index === block.count - 1}
              onClick={() => moveBlock(editor, 1)}
            >
              <FiArrowDown />
            </IconAction>
            <IconAction label="Duplizieren" onClick={() => duplicateBlock(editor)}>
              <FiCopy />
            </IconAction>
            <IconAction label="Löschen" danger onClick={() => deleteBlock(editor)}>
              <FiTrash2 />
            </IconAction>
          </div>
        )}
      </div>

      {block.type === 'image' && (
        <>
          <Field
            id={ids.alt}
            label="Alt-Text"
            hint="Wird Menschen vorgelesen, die das Bild nicht sehen."
          >
            <textarea
              id={ids.alt}
              className="article-field resize-none"
              rows={3}
              placeholder="Was ist auf dem Bild zu sehen?"
              value={text(block.attrs['alt'])}
              maxLength={SITE_POST_IMAGE_ALT_MAX}
              readOnly={readOnly}
              onChange={(event) => set({ alt: event.target.value })}
            />
          </Field>
          <Segments
            label="Breite"
            value={block.attrs['wide'] === true}
            options={[
              { value: false, label: 'Wie Text' },
              { value: true, label: 'Breit' },
            ]}
            onChange={(wide) => set({ wide })}
            disabled={readOnly}
          />
          {fromUnsplash ? (
            // Unsplash asks for its own credit; the site sets it under the picture.
            <div className="flex flex-col gap-1">
              <p className="m-0 font-bold">Bildnachweis</p>
              <p className="m-0 text-sm text-muted-foreground">
                {`Foto: ${credits[src]?.photographer ?? '…'} / Unsplash – steht automatisch unter dem Bild.`}
              </p>
            </div>
          ) : (
            <Field id={ids.credit} label="Bildnachweis">
              <input
                id={ids.credit}
                className="article-field"
                placeholder="Foto: Name"
                value={text(block.attrs['credit'])}
                maxLength={SITE_POST_IMAGE_CREDIT_MAX}
                readOnly={readOnly}
                onChange={(event) => set({ credit: event.target.value })}
              />
            </Field>
          )}
          {!readOnly && Boolean(block.attrs['src']) && (
            <button
              type="button"
              className="article-pill self-start"
              onClick={() => set({ src: '', alt: '' })}
            >
              Bild ersetzen
            </button>
          )}
        </>
      )}
    </div>
  );
}

function IconAction({
  label,
  danger,
  children,
  ...rest
}: {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'flex size-8 items-center justify-center rounded-md text-grey-700 hover:bg-grey-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-grey-300 dark:hover:bg-grey-800',
        danger && 'hover:text-red-700 dark:hover:text-red-400'
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function CheckView({
  fields,
  onFix,
  onClose,
  onPublish,
  publishing,
  published,
}: {
  fields: SitePostFields;
  onFix: (target: CheckTarget) => void;
  onClose: () => void;
  onPublish: () => void;
  publishing: boolean;
  published: boolean;
}) {
  const check = publishCheck(fields);
  const blockers = check.required.filter((item) => !item.ok);
  const open = check.advised.filter((item) => !item.ok);
  const done = [...check.required, ...check.advised].filter((item) => item.ok);
  return (
    <div className="flex flex-col gap-md p-5">
      <div className="flex items-start justify-between gap-xs">
        <h2 className="m-0 mt-1 font-['Raleway',sans-serif] text-[22px] leading-tight font-bold">
          Bereit zum Veröffentlichen?
        </h2>
        <button
          type="button"
          className="article-icon-button"
          aria-label="Schließen"
          onClick={onClose}
        >
          <FiX aria-hidden className="size-5" />
        </button>
      </div>
      {blockers.length > 0 && (
        <CheckList title="Das fehlt noch" items={blockers} onFix={onFix} required />
      )}
      {open.length > 0 && (
        <CheckList title="Das fehlt noch, muss aber nicht sein" items={open} onFix={onFix} />
      )}
      {done.length > 0 && (
        <div>
          <p className="mt-0 mb-1 text-sm text-grey-600 dark:text-grey-400">Passt schon</p>
          <ul className="m-0 list-none p-0">
            {done.map((item) => (
              <li key={item.target} className="flex min-h-10 items-center gap-2.5">
                <FiCheck
                  aria-hidden
                  className="size-[18px] text-primary-600 dark:text-primary-400"
                />
                {item.done}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="button"
        className="article-pill is-filled min-h-12 text-base"
        disabled={publishing || blockers.length > 0}
        onClick={onPublish}
      >
        {published ? 'Änderungen veröffentlichen' : 'Jetzt veröffentlichen'}
      </button>
    </div>
  );
}

function CheckList({
  title,
  items,
  onFix,
  required = false,
}: {
  title: string;
  items: { target: CheckTarget; missing: string }[];
  onFix: (target: CheckTarget) => void;
  required?: boolean;
}) {
  return (
    <div>
      <p
        className={cn(
          'mt-0 mb-1 text-sm',
          required ? 'font-bold text-red-700 dark:text-red-400' : 'text-grey-600 dark:text-grey-400'
        )}
      >
        {title}
      </p>
      <ul className="m-0 list-none p-0">
        {items.map((item) => (
          <li
            key={item.target}
            className="flex min-h-[52px] items-center justify-between gap-2.5 border-b border-grey-200 dark:border-grey-700"
          >
            <span>{item.missing}</span>
            <button
              type="button"
              className="article-text-button is-brand -mr-2.5"
              onClick={() => onFix(item.target)}
            >
              Ergänzen
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
