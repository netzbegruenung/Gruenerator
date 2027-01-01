import {
  DEFAULT_SITE_IMAGE_POSITION,
  siteBlocksOf,
  siteImagePositionSchema,
} from '@gruenerator/contracts';
import { ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';

const POSITION_LABELS = { links: 'Links', rechts: 'Rechts' } as const;

/** One choice among a few, as toggle buttons under a label. */
export function Choice({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="mt-md">
      <p id={id} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </p>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        variant="outline"
        aria-labelledby={id}
        className="justify-start"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="h-auto px-3 py-2">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/**
 * The block's layout variant: the side of a text's picture (only once it has one) and the
 * columns of a card grid from wide screens up. Phones always stack.
 */
export function BlockLayoutField({ blockId }: { blockId: string }) {
  const block = useDraft(
    (d) => siteBlocksOf(d.pages).find((entry) => entry.id === blockId) ?? null
  );
  const { setBlockField } = useDraftActions();
  if (!block) return null;

  if (block.type === 'text') {
    if (!block.imageUrl) return null;
    return (
      <Choice
        id={`${blockId}-image-position`}
        label="Bild steht"
        value={block.imagePosition ?? DEFAULT_SITE_IMAGE_POSITION}
        options={siteImagePositionSchema.options.map((option) => ({
          value: option,
          label: POSITION_LABELS[option],
        }))}
        onChange={(next) => {
          const parsed = siteImagePositionSchema.safeParse(next);
          if (parsed.success) setBlockField(blockId, 'text', { imagePosition: parsed.data });
        }}
      />
    );
  }

  if (
    block.type === 'themes' ||
    block.type === 'highlights' ||
    block.type === 'actions' ||
    block.type === 'posts'
  ) {
    // Two columns turn the articles into a list with small pictures; the create wizard says the same.
    const isPosts = block.type === 'posts';
    return (
      <Choice
        id={`${blockId}-columns`}
        label={isPosts ? 'Darstellung' : 'Spalten'}
        value={String(block.columns ?? 3)}
        options={
          isPosts
            ? [
                { value: '3', label: 'Karten' },
                { value: '2', label: 'Liste' },
              ]
            : [
                { value: '2', label: '2 Spalten' },
                { value: '3', label: '3 Spalten' },
              ]
        }
        // 3 is the default: clearing keeps the stored block as small as before.
        onChange={(next) =>
          setBlockField(blockId, block.type, { columns: next === '2' ? 2 : null })
        }
      />
    );
  }
  return null;
}
