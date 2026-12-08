import { docxDefaultSchemaMappings, DOCXExporter } from '@blocknote/xl-docx-exporter';
import { odtDefaultSchemaMappings, ODTExporter } from '@blocknote/xl-odt-exporter';
import { docsEditorSchema } from '@gruenerator/docs';

// The default mappings only know BlockNote's own types; the exporters throw on
// any custom type of the editor schema that has no entry here.
const mentionAsText = (mention: { props: { userName: string } }) => ({
  type: 'text' as const,
  text: `@${mention.props.userName}`,
  styles: {},
});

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

export function createDocxExporter() {
  return new DOCXExporter(docsEditorSchema, {
    ...docxDefaultSchemaMappings,
    blockMapping: { ...docxDefaultSchemaMappings.blockMapping, image: imageWithOwnAlt },
    inlineContentMapping: {
      ...docxDefaultSchemaMappings.inlineContentMapping,
      mention: (ic, exporter) => exporter.transformStyledText(mentionAsText(ic)),
    },
  });
}

export function createOdtExporter() {
  return new ODTExporter(docsEditorSchema, {
    ...odtDefaultSchemaMappings,
    inlineContentMapping: {
      ...odtDefaultSchemaMappings.inlineContentMapping,
      mention: (ic, exporter) => exporter.transformStyledText(mentionAsText(ic)),
    },
  });
}
