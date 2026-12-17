import { type SiteImageFocus } from '@gruenerator/contracts';
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@gruenerator/ui';
import { FiCrop, FiImage, FiXCircle } from 'react-icons/fi';

/** Which part of a cropped image stays in view, and how to change it. */
export interface ImageFocusControl {
  value: SiteImageFocus | null | undefined;
  onChange: (focus: SiteImageFocus) => void;
}

/** The nine places a cropped image can keep in view; absent means the centre. */
const POSITIONS = [
  { label: 'Oben links', x: 0, y: 0 },
  { label: 'Oben Mitte', x: 50, y: 0 },
  { label: 'Oben rechts', x: 100, y: 0 },
  { label: 'Mitte links', x: 0, y: 50 },
  { label: 'Mitte', x: 50, y: 50 },
  { label: 'Mitte rechts', x: 100, y: 50 },
  { label: 'Unten links', x: 0, y: 100 },
  { label: 'Unten Mitte', x: 50, y: 100 },
  { label: 'Unten rechts', x: 100, y: 100 },
] as const satisfies readonly (SiteImageFocus & { label: string })[];

const positionKey = (focus: SiteImageFocus) => `${focus.x} ${focus.y}`;

/**
 * What can be done with a set image — change it, remove it, and where a crop keeps it in view —
 * as the items of a dropdown menu: the one in an image field and the one a click on an image in
 * the page opens.
 */
export function ImageMenuItems({
  onPick,
  onRemove,
  focus,
}: {
  onPick: () => void;
  onRemove: () => void;
  focus?: ImageFocusControl | undefined;
}) {
  const focusValue = focus?.value ?? { x: 50, y: 50 };
  // Older crops sit between the nine places (25 or 75): named as such, not rounded.
  const position =
    POSITIONS.find((entry) => positionKey(entry) === positionKey(focusValue))?.label ??
    'Eigene Position';
  return (
    <>
      <DropdownMenuItem onSelect={onPick}>
        <FiImage aria-hidden="true" />
        Bild ändern
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={onRemove}>
        <FiXCircle aria-hidden="true" />
        Entfernen
      </DropdownMenuItem>
      {focus && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <FiCrop aria-hidden="true" />
              Position
              <span className="ml-auto pl-4 text-xs text-grey-500">{position}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={positionKey(focusValue)}
                onValueChange={(key) => {
                  const next = POSITIONS.find((entry) => positionKey(entry) === key);
                  if (next) focus.onChange({ x: next.x, y: next.y });
                }}
              >
                {POSITIONS.map((entry) => (
                  <DropdownMenuRadioItem key={entry.label} value={positionKey(entry)}>
                    {entry.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </>
      )}
    </>
  );
}
