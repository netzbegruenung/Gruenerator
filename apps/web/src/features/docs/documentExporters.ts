import { de } from '@blocknote/core/locales';
import { docxDefaultSchemaMappings, DOCXExporter } from '@blocknote/xl-docx-exporter';
import { odtDefaultSchemaMappings, ODTExporter } from '@blocknote/xl-odt-exporter';
import { docsEditorSchema } from '@gruenerator/docs';
import { BorderStyle, Paragraph, ShadingType, TextRun } from 'docx';
import { cloneElement, createElement, Fragment, type ReactElement } from 'react';

// The default mappings only know BlockNote's own types; the exporters throw on
// any custom type of the editor schema that has no entry here.
const mentionAsText = (mention: { props: { userName: string } }) => ({
  type: 'text' as const,
  text: `@${mention.props.userName}`,
  styles: {},
});

// BlockNote's default sends every image address to its own hosted proxy. Our
// addresses are relative, so the proxy cannot load them and the whole export
// fails, and an address with a share token must not leave the page.
const exporterOptions = {
  dictionary: de,
  resolveFileUrl: async (url: string) => url,
};

// A block mapping is typed as a function or `{ withChildren }`; BlockNote's
// own image mapping is the plain function form (only column/columnList use
// `withChildren`), so narrow to it at this boundary.
type ImageMapping = Extract<
  (typeof docxDefaultSchemaMappings.blockMapping)['image'],
  (...args: never[]) => unknown
>;
const defaultImageMapping = docxDefaultSchemaMappings.blockMapping.image as ImageMapping;
const asList = <T>(result: T | T[]): T[] => (Array.isArray(result) ? result : [result]);

// BlockNote's DOCX mapping takes an image's alt text from its caption only.
// The editor renders `<img alt>` from the block's `name` prop, so that is the
// image's own alt text; the caption stays the fallback and the visible
// caption paragraph.
const imageWithOwnAlt: typeof defaultImageMapping = async (block, exporter, ...rest) => {
  const alt = block.props.name;
  if (!alt) return defaultImageMapping(block, exporter, ...rest);
  const withAltAsCaption = asList(
    await defaultImageMapping(
      { ...block, props: { ...block.props, caption: alt } },
      exporter,
      ...rest
    )
  );
  if (!block.props.caption) return withAltAsCaption.slice(0, 1);
  const withCaption = asList(await defaultImageMapping(block, exporter, ...rest));
  return [...withAltAsCaption.slice(0, 1), ...withCaption.slice(1)];
};

type BlockMappingOf<
  Mappings extends { blockMapping: unknown },
  Type extends keyof Mappings['blockMapping'],
> = Extract<Mappings['blockMapping'][Type], (...args: never[]) => unknown>;

const defaultQuoteMapping = docxDefaultSchemaMappings.blockMapping.quote as BlockMappingOf<
  typeof docxDefaultSchemaMappings,
  'quote'
>;

// An image that cannot be loaded (foreign host, deleted file) becomes a link,
// so that it does not fail the whole export.
const defaultFileMapping = docxDefaultSchemaMappings.blockMapping.file as BlockMappingOf<
  typeof docxDefaultSchemaMappings,
  'file'
>;

const imageWithCredit: typeof defaultImageMapping = async (block, ...rest) => {
  let result;
  try {
    result = await imageWithOwnAlt(block, ...rest);
  } catch {
    result = await defaultFileMapping({ ...block, type: 'file' }, ...rest);
  }
  // `credit` is an extra prop of the editor schema, unknown to the default types.
  const { url, credit } = block.props as typeof block.props & { credit?: string };
  if (!url || !credit) return result;
  return [...asList(result), new Paragraph({ style: 'Caption', children: [new TextRun(credit)] })];
};

const quoteWithCite: typeof defaultQuoteMapping = async (block, ...rest) => {
  const quote = await defaultQuoteMapping(block, ...rest);
  const { cite } = block.props as typeof block.props & { cite?: string };
  if (!cite) return quote;
  return [
    ...asList(quote),
    new Paragraph({ style: 'BlockQuote', children: [new TextRun(`— ${cite}`)] }),
  ];
};

type InfoBoxProps = { backgroundColor: string; textColor: string };
const paletteColor = (
  colors: Record<string, { text: string; background: string } | undefined>,
  name: string,
  kind: 'text' | 'background'
) => (name === 'default' ? undefined : colors[name]?.[kind]);

const BOX_BORDER = { style: BorderStyle.SINGLE, size: 8, space: 8, color: '7D797A' };

export function createDocxExporter() {
  return new DOCXExporter(
    docsEditorSchema,
    {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        image: imageWithCredit,
        quote: quoteWithCite,
        infoBox: (block, exporter) => {
          const { backgroundColor, textColor } = block.props as InfoBoxProps;
          const fill = paletteColor(exporter.options.colors, backgroundColor, 'background');
          const color = paletteColor(exporter.options.colors, textColor, 'text');
          return new Paragraph({
            border: { top: BOX_BORDER, left: BOX_BORDER, bottom: BOX_BORDER, right: BOX_BORDER },
            shading: fill ? { type: ShadingType.CLEAR, fill: fill.slice(1) } : undefined,
            run: color ? { color: color.slice(1) } : undefined,
            children: exporter.transformInlineContent(block.content),
          });
        },
      },
      inlineContentMapping: {
        ...docxDefaultSchemaMappings.inlineContentMapping,
        mention: (ic, exporter) => exporter.transformStyledText(mentionAsText(ic)),
      },
    },
    exporterOptions
  );
}

type OdtMapping<Type extends 'image' | 'quote' | 'file'> = BlockMappingOf<
  typeof odtDefaultSchemaMappings,
  Type
>;
const defaultOdtImage = odtDefaultSchemaMappings.blockMapping.image as OdtMapping<'image'>;
const defaultOdtFile = odtDefaultSchemaMappings.blockMapping.file as OdtMapping<'file'>;
const defaultOdtQuote = odtDefaultSchemaMappings.blockMapping.quote as OdtMapping<'quote'>;

const odtImageWithCredit: typeof defaultOdtImage = async (block, ...rest) => {
  let image;
  try {
    image = await defaultOdtImage(block, ...rest);
  } catch {
    image = await defaultOdtFile({ ...block, type: 'file' }, ...rest);
  }
  const { url, credit } = block.props as typeof block.props & { credit?: string };
  if (!url || !credit) return image;
  return createElement(
    Fragment,
    null,
    image,
    createElement('text:p', { 'text:style-name': 'Caption' }, credit)
  );
};

const odtQuoteWithCite: typeof defaultOdtQuote = async (block, exporter, nestingLevel, ...rest) => {
  const quote = (await defaultOdtQuote(block, exporter, nestingLevel, ...rest)) as ReactElement;
  const { cite } = block.props as typeof block.props & { cite?: string };
  if (!cite) return quote;
  // Same paragraph style and indentation as the quote itself.
  const tabs = Array.from({ length: nestingLevel }, (_, key) => createElement('text:tab', { key }));
  return createElement(Fragment, null, quote, cloneElement(quote, undefined, ...tabs, `— ${cite}`));
};

export function createOdtExporter() {
  return new ODTExporter(
    docsEditorSchema,
    {
      ...odtDefaultSchemaMappings,
      blockMapping: {
        ...odtDefaultSchemaMappings.blockMapping,
        image: odtImageWithCredit,
        quote: odtQuoteWithCite,
        infoBox: (block, exporter) => {
          const { backgroundColor, textColor } = block.props as InfoBoxProps;
          const colors = exporter.options.colors;
          const fill = paletteColor(colors, backgroundColor, 'background');
          const color = paletteColor(colors, textColor, 'text');
          const styleName = (exporter as ODTExporter<never, never, never>).registerStyle((name) =>
            createElement(
              'style:style',
              {
                'style:name': name,
                'style:family': 'paragraph',
                'style:parent-style-name': 'Standard',
              },
              createElement('style:paragraph-properties', {
                'fo:border': '1pt solid #7D797A',
                'fo:padding': '0.1in',
                'fo:background-color': fill,
              }),
              createElement('style:text-properties', { 'fo:color': color })
            )
          );
          return createElement(
            'text:p',
            { 'text:style-name': styleName },
            ...exporter.transformInlineContent(block.content)
          );
        },
      },
      inlineContentMapping: {
        ...odtDefaultSchemaMappings.inlineContentMapping,
        mention: (ic, exporter) => exporter.transformStyledText(mentionAsText(ic)),
      },
    },
    exporterOptions
  );
}

/**
 * The page holds its editor as BlockNote's default-schema type, which lacks the
 * article props; at runtime it is always built from `docsEditorSchema`.
 */
export function docsBlocks(editor: { document: unknown }) {
  return editor.document as (typeof docsEditorSchema.Block)[];
}
