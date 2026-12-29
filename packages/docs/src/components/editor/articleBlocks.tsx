/**
 * The article details of the docs editor: image credit and width, quote source
 * and the info box, in the HTML forms of the chat round trip (`blockNoteToHtml`
 * / `injectHtmlIntoFragment`). What inserts and edits them is in `articleDetails.tsx`.
 *
 * A tab whose schema does not know `infoBox` deletes it from the shared doc,
 * so the release reading it went out before the one that inserts it.
 */
import {
  addDefaultPropsExternalHTML,
  createBlockSpec,
  createImageBlockConfig,
  createQuoteBlockConfig,
  defaultBlockSpecs,
  defaultProps,
  imageParse,
  imageRender,
  imageToExternalHTML,
  mergeParagraphs,
  parseDefaultProps,
} from '@blocknote/core';
import { DOMParser } from 'prosemirror-model';

const imageConfig = createImageBlockConfig({});

// BlockNote types its image functions for exactly its own editor; ours only has
// two more props, which they never read.
type ImageEditor = Parameters<ReturnType<typeof imageRender>>[1];

export const articleImageSpec = createBlockSpec(
  {
    ...imageConfig,
    propSchema: {
      ...imageConfig.propSchema,
      credit: { default: '' },
      wide: { default: false },
    },
  },
  {
    meta: { fileBlockAccept: ['image/*'] },
    // `data-credit` and `data-wide` are read from the figure by the props themselves.
    parse: (element) => {
      const parsed = imageParse()(element);
      if (parsed) return parsed;
      // BlockNote only takes a figure with a figcaption; ours may carry just a credit.
      if (element.tagName !== 'FIGURE' || !element.matches('[data-credit], [data-wide]')) {
        return undefined;
      }
      const img = element.querySelector('img');
      return img ? imageParse()(img) : undefined;
    },
    render: (block, editor) => {
      const view = imageRender()(block, editor as unknown as ImageEditor);
      const { url, credit } = block.props;
      if (url && credit) {
        const line = document.createElement('p');
        line.className = 'docs-image-credit';
        line.textContent = credit;
        view.dom.appendChild(line);
      }
      return view;
    },
    toExternalHTML: (block, editor) => {
      const base = imageToExternalHTML()(block, editor as unknown as ImageEditor);
      const { credit, wide } = block.props;
      if (!base || (!credit && !wide)) return base;
      let figure = base.dom;
      if (figure.tagName !== 'FIGURE') {
        figure = document.createElement('figure');
        figure.appendChild(base.dom);
      }
      if (credit) figure.setAttribute('data-credit', credit);
      if (wide) figure.setAttribute('data-wide', 'true');
      return { dom: figure };
    },
    runsBefore: ['file'],
  }
);

const quoteConfig = createQuoteBlockConfig();

/** The source is the last `<footer>`, as the server reads it. */
const quoteFooter = (quote: Element): Element | null =>
  quote.lastElementChild?.tagName === 'FOOTER' ? quote.lastElementChild : null;

/** A plain string, so a line break is read as a space, as the server does. */
function citeText(footer: Element): string {
  const copy = footer.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function quoteElements(cite: string): { quote: HTMLElement; footer: HTMLElement | null } {
  const quote = document.createElement('blockquote');
  if (!cite) return { quote, footer: null };
  const footer = document.createElement('footer');
  footer.textContent = cite;
  return { quote, footer };
}

export const citedQuoteSpec = createBlockSpec(
  {
    ...quoteConfig,
    propSchema: { ...quoteConfig.propSchema, cite: { default: '' } },
  },
  {
    meta: { isolating: false },
    parse: (element) => {
      if (element.tagName !== 'BLOCKQUOTE') return undefined;
      const footer = quoteFooter(element);
      const cite = footer ? citeText(footer) : '';
      return { ...parseDefaultProps(element), ...(cite ? { cite } : {}) };
    },
    // Without this the source would also be read as quoted text.
    parseContent: ({ el, schema }) => {
      const content = el.cloneNode(true) as HTMLElement;
      quoteFooter(content)?.remove();
      // As BlockNote's default parser does: otherwise paragraphs run together.
      mergeParagraphs(content, '<br>');
      return DOMParser.fromSchema(schema).parse(content, {
        topNode: schema.nodes.paragraph!.create(),
        preserveWhitespace: true,
      }).content;
    },
    render: (block) => {
      const { quote, footer } = quoteElements(block.props.cite);
      if (!footer) return { dom: quote, contentDOM: quote };
      const wrapper = document.createElement('div');
      footer.contentEditable = 'false';
      wrapper.append(quote, footer);
      return { dom: wrapper, contentDOM: quote };
    },
    toExternalHTML: (block) => {
      const { quote, footer } = quoteElements(block.props.cite);
      const text = document.createElement('p');
      quote.appendChild(text);
      if (footer) quote.appendChild(footer);
      addDefaultPropsExternalHTML(block.props, quote);
      return { dom: quote, contentDOM: text };
    },
  },
  // Markdown input rules and Mod-Alt-q.
  defaultBlockSpecs.quote.extensions
);

function infoBoxElements(): { dom: HTMLElement; contentDOM: HTMLElement } {
  const dom = document.createElement('aside');
  dom.setAttribute('data-block', 'info-box');
  dom.setAttribute('role', 'note');
  const contentDOM = document.createElement('p');
  dom.appendChild(contentDOM);
  return { dom, contentDOM };
}

export const infoBoxSpec = createBlockSpec(
  {
    type: 'infoBox',
    propSchema: {
      backgroundColor: defaultProps.backgroundColor,
      textColor: defaultProps.textColor,
    },
    content: 'inline',
  },
  {
    parse: (element) => {
      if (element.tagName !== 'ASIDE' || element.getAttribute('data-block') !== 'info-box') {
        return undefined;
      }
      const { backgroundColor, textColor } = parseDefaultProps(element);
      return { backgroundColor, textColor };
    },
    render: () => infoBoxElements(),
    toExternalHTML: (block) => {
      const elements = infoBoxElements();
      addDefaultPropsExternalHTML(block.props, elements.dom);
      return elements;
    },
  }
);
