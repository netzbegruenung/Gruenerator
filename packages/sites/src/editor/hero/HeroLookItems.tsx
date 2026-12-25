import { heroLook, siteHeroLayoutSchema } from '@gruenerator/contracts';
import {
  DropdownMenuRadioGroup,
  DropdownMenuPortal,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@gruenerator/ui';
import { FiLayout } from 'react-icons/fi';

import { useDraftActions, useDraftBlock } from '../../draft/SiteDraftContext';

import { HERO_LAYOUT_LABELS } from './HeroLayoutPicker';

/** The head's three looks as radio items of a dropdown menu: the toolbar's and the canvas menu's. */
export function HeroLookRadioItems({ blockId }: { blockId: string }) {
  const hero = useDraftBlock(blockId, 'hero');
  const { setBlockField } = useDraftActions();
  if (!hero) return null;
  return (
    <DropdownMenuRadioGroup
      value={heroLook(hero)}
      onValueChange={(value) => {
        const layout = siteHeroLayoutSchema.safeParse(value);
        if (layout.success) setBlockField(blockId, 'hero', { layout: layout.data });
      }}
    >
      {siteHeroLayoutSchema.options.map((layout) => (
        <DropdownMenuRadioItem key={layout} value={layout}>
          {HERO_LAYOUT_LABELS[layout]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** „Aussehen“ as a submenu, with the current look beside it. */
export function HeroLookSubmenu({
  blockId,
  subClassName,
}: {
  blockId: string;
  /** The look of the submenu, which opens apart from its menu. */
  subClassName?: string;
}) {
  const hero = useDraftBlock(blockId, 'hero');
  if (!hero) return null;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <FiLayout aria-hidden="true" />
        Aussehen
        <span className="ml-auto pl-4 text-xs text-grey-500">
          {HERO_LAYOUT_LABELS[heroLook(hero)]}
        </span>
      </DropdownMenuSubTrigger>
      {/* In a portal: a menu on glass (backdrop-filter) would clip it otherwise. */}
      <DropdownMenuPortal>
        <DropdownMenuSubContent className={subClassName}>
          <HeroLookRadioItems blockId={blockId} />
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}
