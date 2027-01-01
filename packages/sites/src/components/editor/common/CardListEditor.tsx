import { siteBlocksOf, siteBlockSpec, type SiteCardType } from '@gruenerator/contracts';
import { type ReactNode } from 'react';

import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';

import { AddItemButton } from './AddItemButton';
import { ItemControls } from './ItemControls';

/**
 * The cards of one block as a list in the form: each with move and remove controls, the add
 * button below, capped at the type's card limit. The card's own fields come from `children`.
 */
export function CardListEditor({
  blockId,
  type,
  kind,
  children,
}: {
  blockId: string;
  type: SiteCardType;
  /** Names one card, e.g. "Frage"; the controls say "Frage 2". */
  kind: string;
  children: (itemId: string, index: number) => ReactNode;
}) {
  const { addItem, removeItem, moveItem } = useDraftActions();
  const ids = useDraft((d) => {
    const block = siteBlocksOf(d.pages).find((entry) => entry.id === blockId);
    return block?.type === type ? block.items.map((item) => item.id) : [];
  });
  const max = siteBlockSpec(type).itemMax;

  return (
    <div>
      <ul className="m-0 mb-md flex list-none flex-col gap-xs p-0">
        {ids.map((id, index) => (
          <li
            key={id}
            className="rounded-xl border border-grey-200 bg-background-pure ps-md pe-1 dark:border-grey-700"
          >
            <div className="flex min-h-[52px] items-center justify-between">
              <span className="font-semibold text-foreground">
                {kind} {index + 1}
              </span>
              <ItemControls
                name={`${kind} ${index + 1}`}
                canMoveUp={index > 0}
                canMoveDown={index < ids.length - 1}
                canRemove
                onMoveUp={() => moveItem(blockId, id, index - 1)}
                onMoveDown={() => moveItem(blockId, id, index + 1)}
                onRemove={() => removeItem(blockId, id)}
              />
            </div>
            {children(id, index)}
          </li>
        ))}
      </ul>
      <AddItemButton
        label={kind}
        max={max}
        disabled={ids.length >= max}
        onAdd={() => addItem(blockId)}
      />
    </div>
  );
}
