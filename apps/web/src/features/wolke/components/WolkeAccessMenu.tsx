import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { FiChevronDown } from 'react-icons/fi';

import { ACCESS_HINT, ACCESS_LABEL, WRITE_LOCKED_HINT, type WolkeFolder } from './wolkeFolder';

import { cn } from '@/utils/cn';

/** Auswahl „Nur lesen" / „Lesen und ablegen"; speichert sofort. */
const WolkeAccessMenu = ({ folder }: { folder: WolkeFolder }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button
        type="button"
        aria-label={`Grünerator darf in ${folder.name}: ${ACCESS_LABEL[folder.access]}`}
        className="-ml-2 inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[15px] text-foreground outline-none hover:bg-hover-alt focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 pointer-coarse:min-h-11"
      >
        {ACCESS_LABEL[folder.access]}
        <FiChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-80 rounded-xl p-1.5">
      <DropdownMenuRadioGroup
        value={folder.access}
        onValueChange={(value) => {
          if (value === folder.access) return;
          if (value === 'write' && !folder.writeLocked) folder.setAccess('write');
          if (value === 'read') folder.setAccess('read');
        }}
      >
        {(['read', 'write'] as const).map((access) => {
          const locked = access === 'write' && folder.writeLocked && folder.access !== 'write';
          return (
            <DropdownMenuRadioItem
              key={access}
              value={access}
              // Nicht `disabled`: der gesperrte Punkt bliebe per Tastatur
              // unerreichbar, und damit auch der Grund.
              aria-disabled={locked || undefined}
              onSelect={locked ? (event) => event.preventDefault() : undefined}
              className="items-start rounded-lg py-2 text-[15px]"
            >
              <span>
                <span className={cn('block', locked && 'text-muted-foreground')}>
                  {ACCESS_LABEL[access]}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {locked ? WRITE_LOCKED_HINT : ACCESS_HINT[access]}
                </span>
              </span>
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
);

export default WolkeAccessMenu;
