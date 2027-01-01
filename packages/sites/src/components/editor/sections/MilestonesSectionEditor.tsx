import { CardListEditor } from '../common/CardListEditor';
import { SectionHeading } from '../common/Field';

/** The achievements as a list to add, order and remove; their texts are edited on the page. */
export function MilestonesSectionEditor({ blockId }: { blockId: string }) {
  return (
    <div>
      <SectionHeading>Erfolge</SectionHeading>
      <CardListEditor blockId={blockId} type="milestones" kind="Erfolg">
        {() => null}
      </CardListEditor>
    </div>
  );
}
