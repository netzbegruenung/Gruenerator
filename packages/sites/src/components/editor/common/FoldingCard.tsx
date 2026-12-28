import { cn } from '@gruenerator/shared/utils';
import { useId, useState, type ReactNode } from 'react';
import { FiChevronDown } from 'react-icons/fi';

import { useEditorStore } from '../../../stores/editorStore';

/** The card a click on the page, a publish issue or a focused field is about; null for none. */
function useAskedCard(blockId: string): string | null {
  return useEditorStore((s) => {
    const at =
      s.highlightedElement?.panel === blockId
        ? s.highlightedElement.path
        : s.focusedField?.panel === blockId
          ? s.focusedField.path
          : null;
    const prefix = `blocks.${blockId}.items.`;
    if (at?.startsWith(prefix)) return at.slice(prefix.length).split('.')[0] ?? null;
    return s.selection?.blockId === blockId ? s.selection.itemId : null;
  });
}

/**
 * Which card of a block's form is open: one at a time, the first to begin with. Being asked for
 * a card opens it, so the field to focus is there.
 */
export function useOpenCard(blockId: string, ids: readonly string[]) {
  const asked = useAskedCard(blockId);
  const [openId, setOpenId] = useState<string | null>(() => asked ?? ids[0] ?? null);
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked !== null) setOpenId(asked);
  }
  return [openId, setOpenId] as const;
}

/** One card of a block's form: its name, „⋯“, and its fields while it is open. */
export function FoldingCard({
  name,
  open,
  highlighted,
  onToggle,
  controls,
  children,
}: {
  name: string;
  open: boolean;
  highlighted: boolean;
  onToggle: () => void;
  controls: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        'rounded-xl border border-grey-200 bg-background-pure dark:border-grey-700',
        highlighted && 'border-primary-400 shadow-[0_0_0_2px_rgba(76,175,80,0.2)]'
      )}
    >
      <div className="flex min-h-[52px] items-center pe-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={onToggle}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border-none bg-transparent ps-md pe-1 text-start font-semibold text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
        >
          <FiChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-grey-500 transition-transform motion-reduce:transition-none',
              !open && '-rotate-90'
            )}
          />
          <span className="truncate">{name}</span>
        </button>
        {controls}
      </div>
      {open && (
        <div id={id} className="px-md pt-1">
          {children}
        </div>
      )}
    </div>
  );
}
