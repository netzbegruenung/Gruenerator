/**
 * How a picture and a quote look while writing. The stored nodes are those of
 * `articleRichTextExtensions`; only the editor adds these views, with the fields that belong next
 * to the block (caption, who said it). Everything else about a block sits in the sidebar.
 */
import {
  isUnsplashPhotoUrl,
  SITE_POST_IMAGE_CAPTION_MAX,
  SITE_POST_QUOTE_CITE_MAX,
} from '@gruenerator/contracts';
import { ArticleImage, ArticleQuote } from '@gruenerator/contracts/sites-richtext';
import { useUnsplashCredits } from '@gruenerator/shared/media-library/ui/unsplashCredits';
import { cn } from '@gruenerator/shared/utils';
import { sizedSrc } from '@gruenerator/sites-design';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';

import { useSiteImagePicker } from '../../components/media/useSiteImagePicker';

import { setBlockAttrs } from './blockCommands';

function PictureView({ node, updateAttributes, selected, editor, getPos }: ReactNodeViewProps) {
  const src = typeof node.attrs['src'] === 'string' ? node.attrs['src'] : '';
  const alt = typeof node.attrs['alt'] === 'string' ? node.attrs['alt'] : '';
  const caption = typeof node.attrs['caption'] === 'string' ? node.attrs['caption'] : '';
  const pickImage = useSiteImagePicker();
  const fromUnsplash = isUnsplashPhotoUrl(src);
  const credits = useUnsplashCredits(fromUnsplash ? [src] : []);
  const editable = editor.isEditable;

  if (!src) {
    return (
      <NodeViewWrapper
        className={cn('article-picture-empty', selected && 'is-selected')}
        contentEditable={false}
      >
        <p className="m-0 text-base">Hochladen, aus der Mediathek oder von Unsplash</p>
        {editable && (
          <button
            type="button"
            className="article-pill is-filled"
            onClick={() => pickImage((url) => updateAttributes({ src: url }))}
          >
            Bild auswählen
          </button>
        )}
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="figure"
      className={cn('article-picture', selected && 'is-selected')}
      data-wide={node.attrs['wide'] === true ? '' : undefined}
    >
      <img src={sizedSrc(src, 1200, 'webp')} alt={alt} draggable={false} contentEditable={false} />
      {!alt && editable && (
        <span className="article-picture-flag" contentEditable={false}>
          Alt-Text fehlt
        </span>
      )}
      <input
        aria-label="Bildunterschrift"
        placeholder="Bildunterschrift hinzufügen"
        value={caption}
        maxLength={SITE_POST_IMAGE_CAPTION_MAX}
        readOnly={!editable}
        onChange={(event) => {
          const pos = getPos();
          if (typeof pos === 'number') setBlockAttrs(editor, pos, { caption: event.target.value });
        }}
        className="article-inline-field"
      />
      {fromUnsplash && (
        <p className="m-0 text-xs text-muted-foreground" contentEditable={false}>
          {`Foto: ${credits[src]?.photographer ?? '…'} / Unsplash`}
        </p>
      )}
    </NodeViewWrapper>
  );
}

function QuoteView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const cite = typeof node.attrs['cite'] === 'string' ? node.attrs['cite'] : '';
  return (
    <NodeViewWrapper as="figure" className="article-quote">
      <NodeViewContent<'blockquote'> as="blockquote" />
      <input
        aria-label="Wer sagt das?"
        placeholder="Name und Funktion"
        value={cite}
        maxLength={SITE_POST_QUOTE_CITE_MAX}
        readOnly={!editor.isEditable}
        onChange={(event) => updateAttributes({ cite: event.target.value })}
        className="article-inline-field"
      />
    </NodeViewWrapper>
  );
}

/** The article's picture and quote with their editor views. */
export const EditorPicture = ArticleImage.extend({
  addNodeView: () => ReactNodeViewRenderer(PictureView),
});

export const EditorQuote = ArticleQuote.extend({
  addNodeView: () => ReactNodeViewRenderer(QuoteView),
});
