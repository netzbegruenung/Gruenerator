import { useDraftActions, useDraftBlock } from '../../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { Field, SectionHeading } from '../common/Field';
import { LinkInput } from '../common/LinkInput';

/** The callout's link; its texts are edited on the page. */
export function CalloutSectionEditor({ blockId }: { blockId: string }) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setBlockField } = useDraftActions();
  const block = useDraftBlock(blockId, 'callout');
  if (!block) return null;
  const path = `blocks.${blockId}.buttonUrl`;
  const setLink = (buttonUrl: string) => setBlockField(blockId, 'callout', { buttonUrl });

  return (
    <div>
      <SectionHeading>Aufruf-Band</SectionHeading>
      <Field panel={blockId} path={path} htmlFor={`${blockId}-link`} label="Link des Knopfs">
        <LinkInput
          id={`${blockId}-link`}
          value={block.buttonUrl}
          onChange={setLink}
          inputRef={(el) => registerField(path, el)}
          onFocus={() => handleFieldFocus(blockId, path)}
          onBlur={handleFieldBlur}
        />
      </Field>
    </div>
  );
}
