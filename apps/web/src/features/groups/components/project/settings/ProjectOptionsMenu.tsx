import { type ProjectToggle } from '@gruenerator/shared/groups';
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { PiDotsThree } from 'react-icons/pi';

/** „…" im Kopf eines Widgets mit der Einstellung, die dazu gehört. */
export function ProjectOptionsMenu({ label, toggle }: { label: string; toggle: ProjectToggle }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="-mr-2 rounded-full"
          aria-label={label}
          title="Optionen"
        >
          <PiDotsThree aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Gilt für alle im Projekt
        </DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          checked={toggle.checked}
          disabled={toggle.disabled}
          onCheckedChange={toggle.onChange}
        >
          <span className="flex flex-col">
            {toggle.label}
            <span className="text-xs text-muted-foreground">{toggle.hint}</span>
          </span>
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
