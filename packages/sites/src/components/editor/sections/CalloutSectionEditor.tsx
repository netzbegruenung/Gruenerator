import { SITE_URL_MAX } from '@gruenerator/contracts';
import { Button, Input } from '@gruenerator/ui';

import { useDraftActions, useDraftBlock } from '../../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { Field, SectionHeading } from '../common/Field';
import { LINK_SUGGESTIONS } from '../common/linkSuggestions';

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
        <Input
          ref={(el) => registerField(path, el)}
          id={`${blockId}-link`}
          type="url"
          value={block.buttonUrl}
          onChange={(e) => setLink(e.target.value)}
          onFocus={() => handleFieldFocus(blockId, path)}
          onBlur={handleFieldBlur}
          placeholder="https://... oder #section"
          maxLength={SITE_URL_MAX}
        />
        <div className="flex gap-1.5 mt-2 flex-wrap">
          {LINK_SUGGESTIONS.map((suggestion) => (
            <Button
              key={suggestion.link}
              type="button"
              size="xs"
              variant={block.buttonUrl === suggestion.link ? 'secondary' : 'outline'}
              aria-pressed={block.buttonUrl === suggestion.link}
              onClick={() => setLink(suggestion.link)}
            >
              {suggestion.label}
            </Button>
          ))}
        </div>
      </Field>
    </div>
  );
}
