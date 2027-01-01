import { CardListEditor } from '../common/CardListEditor';
import { SectionHeading } from '../common/Field';

/** The key points as a list to add, order and remove; their texts are edited on the page. */
export function HighlightsSectionEditor({ blockId }: { blockId: string }) {
  return (
    <div>
      <SectionHeading>Kernpunkte</SectionHeading>
      <CardListEditor blockId={blockId} type="highlights" kind="Kernpunkt">
        {() => null}
      </CardListEditor>
    </div>
  );
}
