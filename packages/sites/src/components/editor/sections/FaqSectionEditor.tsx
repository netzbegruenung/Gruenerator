import { CardListEditor } from '../common/CardListEditor';
import { SectionHeading } from '../common/Field';

/** The questions as a list to add, order and remove; question and answer are edited on the page. */
export function FaqSectionEditor({ blockId }: { blockId: string }) {
  return (
    <div>
      <SectionHeading>Fragen</SectionHeading>
      <CardListEditor blockId={blockId} type="faq" kind="Frage">
        {() => null}
      </CardListEditor>
    </div>
  );
}
