import { siteBlocksOf } from '@gruenerator/contracts';
import { HEADED_BLOCK_TYPES } from '@gruenerator/sites-design';
import { Switch } from '@gruenerator/ui';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';

/** The short accent bar under the block's heading; off unless switched on. */
export function BlockHeadingBarField({ blockId }: { blockId: string }) {
  const block = useDraft(
    (d) => siteBlocksOf(d.pages).find((entry) => entry.id === blockId) ?? null
  );
  const { setBlockField } = useDraftActions();
  if (!block || !HEADED_BLOCK_TYPES.has(block.type)) return null;
  const labelId = `${blockId}-heading-bar`;

  return (
    <div className="mt-md flex items-center justify-between gap-3">
      <span id={labelId} className="text-sm font-medium text-foreground">
        Strich unter der Überschrift
      </span>
      <Switch
        aria-labelledby={labelId}
        checked={block.headingBar === true}
        onCheckedChange={(on) =>
          setBlockField(blockId, block.type, { headingBar: on ? true : null })
        }
      />
    </div>
  );
}
